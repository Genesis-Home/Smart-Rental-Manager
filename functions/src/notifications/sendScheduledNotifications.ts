import * as functionsV1 from "firebase-functions/v1";
import {Timestamp} from "firebase-admin/firestore";
import {getMessaging} from "firebase-admin/messaging";
import {db} from "../admin";

/**
 * Sends due booking reminders (check-in / check-out) via FCM.
 * Ported 1:1 from the original functions/index.js (same name, region and
 * schedule) so the deploy updates the existing 1st-gen function in place.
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
      }),
    }));

    for (const notification of notifications) {
      try {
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

    return null;
  });
