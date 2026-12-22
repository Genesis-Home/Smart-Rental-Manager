/**
 * One-time migration for the plans release. Idempotent: safe to re-run.
 *
 *  1. Only with --release: gives every existing Auth user without an
 *     entitlement a 6-month trial starting at that date. Without it, existing
 *     users get their trial on their first sign-in to the new app version
 *     (the `initEntitlement` callable).
 *  2. Back-fills `startDate` / `endDate` on existing bookings (schedules).
 *  3. Sets the `admin: true` custom claim for the given admin emails.
 *
 * Usage (from functions/, with Application Default Credentials):
 *   gcloud auth application-default login
 *   GOOGLE_CLOUD_PROJECT=smartrental-8c487 npm run migrate -- \
 *     --admin-email=admin@gmail.com [--release=2027-01-15] [--dry-run]
 */
import {getAuth} from "firebase-admin/auth";
import {Timestamp} from "firebase-admin/firestore";
import {db} from "../admin";
import {parseBookingDays, dayToDate} from "../bookings/dates";
import {ensureEntitlement} from "../entitlement/store";
import {entitlementRef, schedulesCol} from "../paths";

interface Args {
  release: Date | null;
  adminEmails: string[];
  dryRun: boolean;
}

function parseArgs(argv: string[]): Args {
  let release: Date | null = null;
  const adminEmails: string[] = [];
  let dryRun = false;
  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    else if (arg.startsWith("--release=")) {
      const value = arg.slice("--release=".length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("--release must be YYYY-MM-DD");
      release = new Date(`${value}T00:00:00.000Z`);
    } else if (arg.startsWith("--admin-email=")) {
      adminEmails.push(arg.slice("--admin-email=".length).trim());
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return {release, adminEmails, dryRun};
}

async function migrateTrials(args: Args & {release: Date}) {
  let created = 0;
  let existing = 0;
  let pageToken: string | undefined;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    for (const user of page.users) {
      if (args.dryRun) {
        const snap = await entitlementRef(user.uid).get();
        if (snap.exists) existing++;
        else created++;
        continue;
      }
      if (await ensureEntitlement(user.uid, args.release)) created++;
      else existing++;
    }
    pageToken = page.pageToken;
  } while (pageToken);
  console.log(`Trials: ${created} created, ${existing} already had an entitlement`);
}

async function backfillBookingDates(args: Args) {
  const snap = await schedulesCol().get();
  const writer = db.bulkWriter();
  let updated = 0;
  const unparsed: string[] = [];
  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.endDate instanceof Timestamp) continue;
    const days = parseBookingDays(data);
    if (!days) {
      unparsed.push(doc.id);
      continue;
    }
    updated++;
    if (!args.dryRun) {
      writer.update(doc.ref, {
        startDate: Timestamp.fromDate(dayToDate(days.startDay)),
        endDate: Timestamp.fromDate(dayToDate(days.endDay)),
      });
    }
  }
  await writer.close();
  console.log(`Bookings: ${updated} back-filled, ${unparsed.length} could not be parsed`);
  if (unparsed.length) console.log(`  unparsed ids: ${unparsed.join(", ")}`);
}

async function setAdminClaims(args: Args) {
  for (const email of args.adminEmails) {
    const user = await getAuth().getUserByEmail(email);
    if (user.customClaims?.admin === true) {
      console.log(`Admin claim already set: ${email}`);
      continue;
    }
    if (!args.dryRun) {
      await getAuth().setCustomUserClaims(user.uid, {...user.customClaims, admin: true});
    }
    console.log(`Admin claim set: ${email} (user must sign in again to refresh the token)`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.dryRun) console.log("DRY RUN — nothing is written");
  if (args.release) {
    console.log(`Trials from release date ${args.release.toISOString().slice(0, 10)}`);
    await migrateTrials({...args, release: args.release});
  } else {
    console.log("Trials: skipped (they start on each user's first sign-in to the new app)");
  }
  await backfillBookingDates(args);
  await setAdminClaims(args);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
