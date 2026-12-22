import * as functionsV1 from "firebase-functions/v1";
import {Timestamp} from "firebase-admin/firestore";
import {getMessaging} from "firebase-admin/messaging";
import {logger} from "firebase-functions";
import {db} from "../admin";
import {isStaleReminder} from "./staleness";

/**
 * Sends due booking reminders (check-in / check-out) via FCM.
 * Ported from the original functions/index.js (same name, region and
 * schedule). Reminders more than a day late are deleted without being sent,
 * so a backlog never reaches users all at once.
 */
export const sendScheduledNotifications = functionsV1
  .region("us-central1")
  .pubsub.schedule("every 1 minutes")
  .onRun(async () => {
    const now = Timestamp.now();

    const snapshot = await db
      .collection("scheduledNotifications")
      .where("scheduledTime", "<=", now)
      .get();

    const notifications = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...(doc.data() as {
        userId: string;
        title?: string;
        body?: string;
        type?: unknown;
        bookingId?: unknown;
        scheduledTime?: Timestamp;
      }),
    }));

    let dropped = 0;
    for (const notification of notifications) {
      try {
        if (isStaleReminder(notification.scheduledTime, now.toMillis())) {
          // Too late to be useful: remove without notifying the user.
          await db.collection("scheduledNotifications").doc(notification.id).delete();
          dropped++;
          continue;
        }

        const userDoc = await db.collection("users").doc(notification.userId).get();
        const userData = userDoc.data();
        const userTokens: string[] = userData && userData.tokens ? userData.tokens : [];

        if (userTokens.length > 0) {
          await getMessaging().sendEachForMulticast({
            tokens: userTokens,
            notification: {
              title: notification.title,
              body: notification.body,
            },
            data: {
              type: notification.type ? String(notification.type) : "",
              bookingId: notification.bookingId ? String(notification.bookingId) : "",
            },
          });
        }

        await db.collection("deliveredNotifications").add({
          userId: notification.userId,
          title: notification.title,
          body: notification.body,
          type: notification.type,
          bookingId: notification.bookingId,
          sentAt: Timestamp.now(),
        });

        await db.collection("scheduledNotifications").doc(notification.id).delete();
      } catch (error) {
        console.error("Error sending notification:", error);
      }
    }

    if (dropped > 0) logger.info("Dropped stale reminders", {dropped});
    return null;
  });
