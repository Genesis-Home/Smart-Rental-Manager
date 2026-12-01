import { Dispatch } from "redux";
import { CommonActions, NavigationProp } from "@react-navigation/native";
import auth from "@react-native-firebase/auth";
import firestore from "@react-native-firebase/firestore";
import storage from "@react-native-firebase/storage";
import { deleteItem, setItem, getItem } from "../../services/assynsStorage";
import Toast from "react-native-toast-message";
import getFirebaseErrorMessage from "../../services/firebaseErrorHandler";
import { scheduleBookingNotifications } from "../../services/notificationService";
import axios from "axios";
import RNFS from "react-native-fs";
import { Platform } from "react-native";
import { buildVisitConfirmationHtml } from "../../services/emailTemplates";
import { Location } from "../../types/types";
import { generateSchedulePDF } from "../../services/pdfService";
export const getCurrentUser =
  (navigation: NavigationProp<any>): any =>
    async (dispatch: Dispatch) => {
      try {
        const user = await getItem("user", null);
        if (user) {
          dispatch({ type: "SET_USER", payload: user });
          return user;
        }
        return null;
      } catch (error) {
        console.error("Error getting current user:", error);
        return null;
      }
    };

export const sendEmail =
  (
    navigation: NavigationProp<any>,
    email: string,
    clientName: string,
    phoneNum: string,
    visitDates: string,
    checkInTime: string,
    checkOutTime: string,
    numberOfVisitors: string,
    numberOfInfants: string,
    property: string,
    location: Location,
    agreedPrice: string,
    advanceAmount: string,
    pdfPath?: string,
    imageUrls?: string[],
    scheduleId?: string,
    silent: boolean = false
  ): any =>
    async (dispatch: Dispatch) => {
      try {
        const formattedVisitDates = visitDates.replace(" - ", " to ");
        const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.long}`;
        const balance =
          parseFloat(agreedPrice) - parseFloat(advanceAmount || "0");
        const balanceAmount = Number.isInteger(balance)
          ? balance.toString()
          : balance.toFixed(2);

        let message = `Visit Details:\n\n📅 Visit Date: ${formattedVisitDates}\n⏰ Check In Time: ${checkInTime}\n⏰ Check Out Time: ${checkOutTime}\n`;

        if (numberOfVisitors && numberOfVisitors.trim() !== "") {
          message += `👨‍👩‍👧‍👦 Number of Visitors: ${numberOfVisitors}\n`;
        }
        if (numberOfInfants && numberOfInfants.trim() !== "") {
          message += `👶 Number of Infants: ${numberOfInfants}\n`;
        }

        message += `🏠 Property Address: ${location.address}\n\n`;
        message += `💰 Financial Details:\n`;
        message += `Agreed Price: ${agreedPrice}\n`;
        message += `Down Payment: ${advanceAmount || "0"}\n`;
        message += `Balance Amount: ${balanceAmount}\n\n`;
        message += `🗺️ Google Maps Location: ${googleMapsUrl}`;

        // Prepare HTML email
        const html = buildVisitConfirmationHtml({
          clientName,
          phoneNum,
          email,
          visitDates: formattedVisitDates,
          checkInTime,
          checkOutTime,
          numberOfVisitors,
          numberOfInfants,
          property,
          location,
          agreedPrice,
          advanceAmount,
          balanceAmount,
          images: [], // optionally populated below
          otherDetails: "",
        });

        // Prepare optional PDF attachment as base64
        let pdfAttachment: { pdfBase64: string; pdfFileName: string } | undefined = undefined;
        if (pdfPath) {
          try {
            const pathForRead = pdfPath.startsWith("file://") ? pdfPath.replace("file://", "") : pdfPath;
            const pdfBase64 = await RNFS.readFile(pathForRead, "base64");
            const pdfFileName = (pathForRead.split("/").pop() || "Booking_Invoice.pdf");
            pdfAttachment = { pdfBase64, pdfFileName };
          } catch (e) {
            // Continue without attachment if reading fails
            console.warn("Failed to read PDF for email attachment:", e);
          }
        }

        const response = await axios.post(
          "https://api-youshwrkza-uc.a.run.app/send-email",
          {
            to: email,
            subject: "Your visit is confirmed",
            message, // plain-text fallback
            html, // rich HTML body
            ...(pdfAttachment ? pdfAttachment : {}),
            imageUrls: imageUrls && imageUrls.length ? imageUrls : undefined,
          },
          {
            headers: {
              "Content-Type": "application/json",
            },
          }
        );

        console.log("Email sent successfully:", response.data);

        if (!silent) {
          // Fetch property images and otherDetails before navigating
          let images = [];
          let otherDetails = '';
          if (property) {
            try {
              const propertyDoc = await firestore().collection('properties').doc(property).get();
              if (propertyDoc.exists) {
                const propertyData = propertyDoc.data();
                images = propertyData?.images || [];
                otherDetails = propertyData?.otherDetails || '';
              }
            } catch (e) {
              // Optionally handle error
            }
          }
          navigation.navigate("AutomatedEmail", {
            visitDetails: {
              visitDates: formattedVisitDates,
              checkInTime,
              checkOutTime,
              ...(numberOfVisitors && { numberOfVisitors }),
              ...(numberOfInfants && { numberOfInfants }),
              property,
              location,
              agreedPrice,
              advanceAmount,
              balanceAmount,
              scheduleId,
              clientName,
              phoneNum,
              email,
              images,
              otherDetails,
            },
            pdfPath: pdfPath,
          });
        }
      } catch (error) {
        console.error("Error sending email:", error);
        if (!silent) {
          Toast.show({
            type: "error",
            text1: "Failed to send email",
            position: "bottom",
          });
        }
      }
    };

export const loginUser =
  (credentials: any, isSelectedRemember: any, navigation: any) =>
    async (dispatch: any) => {
      try {
        dispatch({ type: "IS_LOADER", payload: true });
        const userCredential = await auth().signInWithEmailAndPassword(
          credentials.email,
          credentials.password
        );

        const user = (userCredential.user as any)._user;
        const userDoc = await firestore().collection("users").doc(user.uid).get();
        const userData = userDoc.data();

        if (!userData) {
          throw new Error("User data not found");
        }

        isSelectedRemember && setItem("user", userData);
        !isSelectedRemember && deleteItem("user");

        dispatch({ type: "SET_USER", payload: userData });
        dispatch({ type: "IS_LOADER", payload: false });

        navigation.dispatch(
          CommonActions.reset({ index: 0, routes: [{ name: "Tabs" }] })
        );

        const customMessage = await getFirebaseErrorMessage("Login successful!");
        Toast.show({ type: "success", text1: customMessage, position: "bottom" });
      } catch (error) {
        console.log(error, "loginUser_error");
        dispatch({ type: "IS_LOADER", payload: false });
        const errorMessage = await getFirebaseErrorMessage((error as any).code);
        Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
      }
    };

export const registerUser =
  (credentials: any, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });
      const userCredential = await auth().createUserWithEmailAndPassword(
        credentials.email,
        credentials.password
      );
      const userId = userCredential.user.uid;
      await firestore().collection("users").doc(userId).set({
        agencyName: credentials.agencyName,
        ownerName: credentials.ownerName,
        email: credentials.email,
        profilePhoto: null,
        userId: userId,
        createdAt: firestore.FieldValue.serverTimestamp(),
      });

      dispatch({ type: "IS_LOADER", payload: false });
      const customMessage = await getFirebaseErrorMessage(
        "User registered successfully!"
      );
      Toast.show({ type: "success", text1: customMessage, position: "bottom" });
      navigation.navigate("Signin");
    } catch (error) {
      console.log(error, "registerUser_error");
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const forgotPassword =
  (email: string, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });
      await auth().sendPasswordResetEmail(email);
      const customMessage = await getFirebaseErrorMessage(
        "Password reset email sent successfully."
      );
      Toast.show({ type: "success", text1: customMessage, position: "bottom" });
      dispatch({ type: "IS_LOADER", payload: false });
      navigation.navigate("Signin");
    } catch (error) {
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const addProperty =
  (formData: any, userId: string, navigation: any) => async (dispatch: any) => {
    console.log(formData, "formData");
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const propertyRef = firestore().collection("properties").doc();
      const propertyData = {
        title: formData.title,
        description: formData.description,
        otherDetails: formData.otherDetails,
        notes: formData.notes || "",
        location: formData.location,
        images: formData.images,
        imagesBefore: formData.imagesBefore || [],
        imagesAfter: formData.imagesAfter || [],
        revenue: 0,
        createdBy: userId,
        createdAt: firestore.FieldValue.serverTimestamp(),
      };

      await propertyRef.set(propertyData);

      const snapshot = await firestore().collection("properties").get();

      if (snapshot.empty) {
        dispatch({ type: "SET_PROPERTIES", payload: [] });
      } else {
        const properties = snapshot.docs
          .map((doc: any) => ({
            ...doc.data(),
            id: doc.id,
          }))
          .sort(
            (a: any, b: any) =>
              b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime()
          );
        dispatch({ type: "SET_PROPERTIES", payload: properties });
      }

      dispatch({ type: "IS_LOADER", payload: false });
      const customMessage = await getFirebaseErrorMessage(
        "Property added successfully"
      );
      Toast.show({
        type: "success",
        text1: customMessage,
        position: "bottom",
      });

      navigation.navigate("Tabs", { screen: "Home1" });
    } catch (error: any) {
      console.error("Add Property Error:", error);
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage(
        "Failed to add property. Please try again."
      );
      Toast.show({
        type: "error",
        text1: errorMessage,
        position: "bottom",
      });
    }
  };

export const fetchProperties = () => async (dispatch: any) => {
  try {
    dispatch({ type: "IS_LOADER", payload: true });

    const snapshot = await firestore().collection("properties").get();

    if (snapshot.empty) {
      dispatch({ type: "SET_PROPERTIES", payload: [] });
    } else {
      const properties = snapshot.docs
        .map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }))
        .sort(
          (a: any, b: any) =>
            b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime()
        );
      dispatch({ type: "SET_PROPERTIES", payload: properties });
    }
    dispatch({ type: "IS_LOADER", payload: false });
  } catch (error) {
    console.log(error, "fetchProperty_error");
    dispatch({ type: "IS_LOADER", payload: false });

    const errorMessage = await getFirebaseErrorMessage((error as any).code);
    Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
  }
};

export const fetchPropertyById =
  (propertyId: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const propertyDoc = await firestore()
        .collection("properties")
        .doc(propertyId)
        .get();

      if (!propertyDoc.exists) {
        dispatch({ type: "SET_PROPERTY", payload: null });
        const errorMessage = await getFirebaseErrorMessage(
          "Property not found."
        );
        Toast.show({
          type: "error",
          text1: errorMessage,
          position: "bottom",
        });
      } else {
        const property = {
          ...propertyDoc.data(),
          id: propertyDoc.id,
        };
        dispatch({ type: "SET_PROPERTY", payload: property });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchPropertyById_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const fetchPropertiesByUserID =
  (userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const snapshot = await firestore()
        .collection("properties")
        .where("createdBy", "==", userID)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_PROPERTIES", payload: [] });
      } else {
        const properties = snapshot.docs
          .map((doc: any) => ({
            ...doc.data(),
            id: doc.id,
          }))
          .sort(
            (a: any, b: any) =>
              b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime()
          );
        dispatch({ type: "SET_USER_PROPERTIES", payload: properties });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchproperty_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const addContact =
  (formData: any, userId: string, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      // First, check if a contact with the same email and phone already exists
      const existingContactsSnapshot = await firestore()
        .collection("contacts")
        .where("createdBy", "==", userId)
        .get();

      if (!existingContactsSnapshot.empty) {
        const existingContacts = existingContactsSnapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));

        // Check if any contact has both the same email and phone number
        const duplicateContact = existingContacts.find(
          (contact: any) =>
            contact.emailAddress?.toLowerCase() === formData.email?.toLowerCase() &&
            contact.phoneNumber === formData.phoneNum
        );
        if (duplicateContact) {
          // Contact with same email and phone already exists, do nothing
          dispatch({ type: "IS_LOADER", payload: false });
          const customMessage = await getFirebaseErrorMessage(
            "Contact with this email and phone number already exists"
          );
          Toast.show({
            type: "info",
            text1: customMessage,
            position: "bottom",
          });
           return false;
        }
      }

      // No duplicate found, proceed with creating new contact
      const contactRef = firestore().collection("contacts").doc();
      const contactData = {
        name: formData.name,
        emailAddress: formData.email,
        phoneNumber: formData.phoneNum,
        notes: formData.notes,
        createdBy: userId,
        createdAt: firestore.FieldValue.serverTimestamp(),
      };

      await contactRef.set(contactData);

      // Fetch updated contacts list after creating new contact
      const snapshot = await firestore()
        .collection("contacts")
        .where("createdBy", "==", userId)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_CONTACTS", payload: [] });
      } else {
        const contacts = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_CONTACTS", payload: contacts });
      }

      dispatch({ type: "IS_LOADER", payload: false });
      const customMessage = await getFirebaseErrorMessage(
        "Contact added successfully"
      );
      Toast.show({
        type: "success",
        text1: customMessage,
        position: "bottom",
      });

      navigation.goBack();
      return true;
    } catch (error: any) {
      console.error("Add Contact Error:", error);
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage(
        "Failed to add contact. Please try again."
      );
      Toast.show({
        type: "error",
        text1: errorMessage,
        position: "bottom",
      });
      return false;
    }
  };

export const fetchContactsByUserID =
  (userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const snapshot = await firestore()
        .collection("contacts")
        .where("createdBy", "==", userID)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_CONTACTS", payload: [] });
      } else {
        const contacts = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_CONTACTS", payload: contacts });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchcontact_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const logoutUser = (navigation: any) => async (dispatch: any) => {
  try {
    dispatch({ type: "IS_LOADER", payload: true });
    await auth().signOut();
    deleteItem("user");
    navigation.replace("Signin");
    dispatch({ type: "IS_LOADER", payload: false });
    const customMessage = await getFirebaseErrorMessage("logout successfully!");
    Toast.show({
      type: "success",
      text1: customMessage,
      position: "bottom",
    });
  } catch (error) {
    const errorMessage = await getFirebaseErrorMessage((error as any).message);
    dispatch({ type: "IS_LOADER", payload: false });
    Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
  }
};

// Collects every Firebase Storage download URL found anywhere inside a document.
const collectStorageUrls = (value: any, out: Set<string>) => {
  if (typeof value === "string") {
    if (value.includes("firebasestorage.googleapis.com")) out.add(value);
  } else if (Array.isArray(value)) {
    value.forEach((v) => collectStorageUrls(v, out));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectStorageUrls(v, out));
  }
};

// Permanently deletes the signed-in user's account and all data they created.
// Re-authenticates first (Firebase requires a recent login to delete a user).
export const deleteAccount =
  (password: string, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });
      const currentUser = auth().currentUser;
      if (!currentUser || !currentUser.email) {
        throw { code: "auth/no-current-user" };
      }

      const credential = auth.EmailAuthProvider.credential(
        currentUser.email,
        password
      );
      await currentUser.reauthenticateWithCredential(credential);

      const uid = currentUser.uid;
      const db = firestore();
      const owned = await Promise.all([
        db.collection("properties").where("createdBy", "==", uid).get(),
        db.collection("schedules").where("createdBy", "==", uid).get(),
        db.collection("contacts").where("createdBy", "==", uid).get(),
        db.collection("scheduledNotifications").where("userId", "==", uid).get(),
        db.collection("deliveredNotifications").where("userId", "==", uid).get(),
      ]);
      const userDoc = await db.collection("users").doc(uid).get();

      const refs = owned.flatMap((snap) => snap.docs.map((d: any) => d.ref));
      if (userDoc.exists) refs.push(userDoc.ref);

      // Uploaded photos (property images, profile photo). Best effort: a file
      // that is already gone or not deletable must not block account deletion.
      const urls = new Set<string>();
      owned[0].docs.forEach((d: any) => collectStorageUrls(d.data(), urls));
      collectStorageUrls(userDoc.data(), urls);
      await Promise.all(
        [...urls].map((url) =>
          storage()
            .refFromURL(url)
            .delete()
            .catch((e: any) => console.log("deleteAccount_storage", url, e?.code))
        )
      );

      // Firestore batches are limited to 500 writes.
      for (let i = 0; i < refs.length; i += 450) {
        const batch = db.batch();
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      await currentUser.delete();
      await deleteItem("user");
      dispatch({ type: "SET_USER", payload: null });
      dispatch({ type: "IS_LOADER", payload: false });
      navigation.replace("Signin");
      const customMessage = await getFirebaseErrorMessage(
        "Account deleted successfully!"
      );
      Toast.show({ type: "success", text1: customMessage, position: "bottom" });
      return true;
    } catch (error) {
      console.log(error, "deleteAccount_error");
      dispatch({ type: "IS_LOADER", payload: false });
      const code = (error as any)?.code;
      // Re-authentication only fails on these codes when the password is wrong.
      const isWrongPassword =
        code === "auth/invalid-credential" || code === "auth/wrong-password";
      const errorMessage = await getFirebaseErrorMessage(
        isWrongPassword
          ? "Incorrect password. Please try again."
          : code || (error as any)?.message
      );
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
      return false;
    }
  };

export const updateUser =
  (credentials: any, userId: any, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const userRef = firestore().collection("users").doc(userId);
      const currentUserDoc = await userRef.get();
      const currentUserData = currentUserDoc.data();

      if (!currentUserData) {
        throw new Error("User not found");
      }

      const { password, confirmPassword, ...userDataWithoutPassword } =
        credentials;

      const updateData = {
        ...userDataWithoutPassword,
        profilePhoto: credentials.profilePhoto || currentUserData.profilePhoto,
        ...(currentUserData.role &&
          !userDataWithoutPassword.role && { role: currentUserData.role }),
        ...(currentUserData.expertise &&
          !userDataWithoutPassword.expertise && {
          expertise: currentUserData.expertise,
        }),
      };

      await userRef.update(updateData);

      const updatedUserDoc = await userRef.get();
      const updatedUserData = updatedUserDoc.data();

      if (!updatedUserData) {
        throw new Error("Failed to get updated user data");
      }

      await setItem("user", updatedUserData);
      dispatch({ type: "SET_USER", payload: updatedUserData });
      dispatch({ type: "IS_LOADER", payload: false });

      const customMessage = await getFirebaseErrorMessage(
        "User updated successfully!"
      );
      Toast.show({ type: "success", text1: customMessage, position: "bottom" });
      navigation.goBack();
    } catch (error) {
      console.log(error, "updateUser_error");
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const addSchedule =
  (formData: any, userId: string, navigation: any) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const scheduleRef = firestore().collection("schedules").doc();
      const scheduleId = scheduleRef.id;
      const scheduleData = {
        id: scheduleId,
        clientName: formData.clientName,
        email: formData.email,
        phoneNum: formData.phoneNum,
        visitDates: formData.visitDates,
        checkInTime: formData.checkInTime,
        checkOutTime: formData.checkOutTime,
        property: formData.property,
        propertyId: formData.propertyId,
        revenue: formData.revenue,
        numberOfVisitors: formData.numberOfVisitors,
        numberOfInfants: formData.numberOfInfants,
        location: formData.location,
        agreedPrice: formData.agreedPrice,
        advanceAmount: formData.advanceAmount,
        createdBy: userId,
        createdAt: firestore.FieldValue.serverTimestamp(),
        notes: formData.notes || "",
        imagesAfter: formData.imagesAfter || [],
      };

      await scheduleRef.set(scheduleData);

      // Generate PDF immediately
      let pdfPath = null;
      try {
        pdfPath = await generateSchedulePDF(scheduleData);
      } catch (error) {
        console.error("PDF generation error:", error);
        // Continue without PDF if generation fails
      }

      // Send email immediately
      try {
        await scheduleBookingNotifications(scheduleData);
        if (formData.email) {
          await dispatch(
            sendEmail(
              navigation,
              formData.email,
              formData.clientName,
              formData.phoneNum,
              formData.visitDates,
              formData.checkInTime,
              formData.checkOutTime,
              formData.numberOfVisitors,
              formData.numberOfInfants,
              formData.property,
              formData.location,
              formData.agreedPrice,
              formData.advanceAmount,
              pdfPath || undefined,
              (formData.imagesAfter || []).slice(0, 10),
              scheduleId,
              true
            )
          );
        }
      } catch (error) {
        console.error("Email sending error:", error);
      }

      dispatch({ type: "IS_LOADER", payload: false });

      navigation.navigate("AutomatedEmail", {
        visitDetails: {
          visitDates: formData.visitDates.replace(" - ", " to "),
          checkInTime: formData.checkInTime,
          checkOutTime: formData.checkOutTime,
          ...(formData.numberOfVisitors && {
            numberOfVisitors: formData.numberOfVisitors,
          }),
          ...(formData.numberOfInfants && {
            numberOfInfants: formData.numberOfInfants,
          }),
          property: formData.property,
          location: formData.location,
          agreedPrice: formData.agreedPrice,
          advanceAmount: formData.advanceAmount,
          balanceAmount: (
            parseFloat(formData.agreedPrice) -
            parseFloat(formData.advanceAmount || "0")
          ).toFixed(2),
          scheduleId,
          clientName: formData.clientName,
          phoneNum: formData.phoneNum,
          email: formData.email,
        },
        pdfPath: pdfPath,
      });

      Toast.show({
        type: "success",
        text1: "Schedule added successfully",
        position: "bottom",
      });
    } catch (error: any) {
      console.error("Add Schedule Error:", error);
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage(
        "Failed to add schedule. Please try again."
      );
      Toast.show({
        type: "error",
        text1: errorMessage,
        position: "bottom",
      });
    }
  };

export const fetchSchedulesByUserID =
  (userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const snapshot = await firestore()
        .collection("schedules")
        .where("createdBy", "==", userID)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_SCHEDULES", payload: [] });
      } else {
        const schedules = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_SCHEDULES", payload: schedules });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchschedule_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const fetchSchedulesByPropertyIdAndUserId =
  (propertyId: string, userId: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const snapshot = await firestore()
        .collection("schedules")
        .where("propertyId", "==", propertyId)
        .where("createdBy", "==", userId)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_PROPERTY_SCHEDULES", payload: [] });
      } else {
        const schedules = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_PROPERTY_SCHEDULES", payload: schedules });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchSchedulesByPropertyIdAndUserId_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const updatePropertyRevenue =
  (propertyId: string, newRevenue: number) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      await firestore().collection("properties").doc(propertyId).update({
        revenue: newRevenue,
      });

      const updatedPropertyDoc = await firestore()
        .collection("properties")
        .doc(propertyId)
        .get();

      const updatedProperty = {
        ...updatedPropertyDoc.data(),
        id: updatedPropertyDoc.id,
      };

      dispatch({ type: "SET_PROPERTY", payload: updatedProperty });

      dispatch({ type: "IS_LOADER", payload: false });
      console.log("Revenue Updated Successfully");
    } catch (error) {
      console.log(error, "updatePropertyRevenue_error");
      dispatch({ type: "IS_LOADER", payload: false });
    }
  };

export const fetchNotificationsByUserID =
  (userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const snapshot = await firestore()
        .collection("deliveredNotifications")
        .where("userId", "==", userID)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_NOTIFICATIONS", payload: [] });
      } else {
        const notifications = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_NOTIFICATIONS", payload: notifications });
      }
      dispatch({ type: "IS_LOADER", payload: false });
    } catch (error) {
      console.log(error, "fetchnotification_error");
      dispatch({ type: "IS_LOADER", payload: false });

      const errorMessage = await getFirebaseErrorMessage((error as any).code);
      Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
    }
  };

export const deletePropertyById =
  (propertyId: string, userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });

      const schedulesSnapshot = await firestore()
        .collection("schedules")
        .where("propertyId", "==", propertyId)
        .get();

      const deletePromises = schedulesSnapshot.docs.map(
        (doc: firestore.QueryDocumentSnapshot) =>
          firestore().collection("schedules").doc(doc.id).delete()
      );
      await Promise.all(deletePromises);

      await firestore().collection("properties").doc(propertyId).delete();

      const snapshotuserproperties = await firestore()
        .collection("properties")
        .where("createdBy", "==", userID)
        .get();

      if (snapshotuserproperties.empty) {
        dispatch({ type: "SET_USER_PROPERTIES", payload: [] });
      } else {
        const properties = snapshotuserproperties.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_PROPERTIES", payload: properties });
      }

      const snapshotproperties = await firestore()
        .collection("properties")
        .get();

      if (snapshotproperties.empty) {
        dispatch({ type: "SET_PROPERTIES", payload: [] });
      } else {
        const properties = snapshotproperties.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_PROPERTIES", payload: properties });
      }

      const updatedSchedulesSnapshot = await firestore()
        .collection("schedules")
        .where("createdBy", "==", userID)
        .get();

      if (updatedSchedulesSnapshot.empty) {
        dispatch({ type: "SET_USER_SCHEDULES", payload: [] });
      } else {
        const schedules = updatedSchedulesSnapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_SCHEDULES", payload: schedules });
      }

      dispatch({ type: "IS_LOADER", payload: false });
      const customMessage = await getFirebaseErrorMessage(
        "Property deleted successfully"
      );
      Toast.show({
        type: "success",
        text1: customMessage,
        position: "bottom",
      });
    } catch (error) {
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage(
        (error as any).code || "Failed to delete property and its schedules"
      );
      Toast.show({
        type: "error",
        text1: errorMessage,
        position: "bottom",
      });
    }
  };

export const updateProperty =
  (propertyId: string, formData: any, navigation: any) =>
    async (dispatch: any) => {
      try {
        dispatch({ type: "IS_LOADER", payload: true });

        const propertyData = {
          title: formData.title,
          description: formData.description,
          otherDetails: formData.otherDetails,
          notes: formData.notes || "",
          location: formData.location,
          images: formData.images,
          imagesBefore: formData.imagesBefore || [],
          imagesAfter: formData.imagesAfter || [],
          updatedAt: firestore.FieldValue.serverTimestamp(),
        };

        await firestore()
          .collection("properties")
          .doc(propertyId)
          .update(propertyData);

        const propertyDoc = await firestore()
          .collection("properties")
          .doc(propertyId)
          .get();
        const updatedProperty = {
          ...propertyDoc.data(),
          id: propertyDoc.id,
        };
        dispatch({ type: "SET_PROPERTY", payload: updatedProperty });

        const snapshot = await firestore()
          .collection("properties")
          .where("createdBy", "==", formData.createdBy)
          .get();

        if (snapshot.empty) {
          dispatch({ type: "SET_USER_PROPERTIES", payload: [] });
        } else {
          const properties = snapshot.docs
            .map((doc: any) => ({
              ...doc.data(),
              id: doc.id,
            }))
            .sort(
              (a: any, b: any) =>
                b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime()
            );
          dispatch({ type: "SET_USER_PROPERTIES", payload: properties });
        }

        dispatch({ type: "IS_LOADER", payload: false });
        const customMessage = await getFirebaseErrorMessage(
          "Property updated successfully"
        );
        Toast.show({
          type: "success",
          text1: customMessage,
          position: "bottom",
        });

        navigation.navigate("Tabs", { screen: "Home1" });
      } catch (error: any) {
        console.error("Update Property Error:", error);
        dispatch({ type: "IS_LOADER", payload: false });
        const errorMessage = await getFirebaseErrorMessage(
          "Failed to update property. Please try again."
        );
        Toast.show({
          type: "error",
          text1: errorMessage,
          position: "bottom",
        });
      }
    };

export const deleteContact =
  (contactId: string, userID: string) => async (dispatch: any) => {
    try {
      dispatch({ type: "IS_LOADER", payload: true });
      await firestore().collection("contacts").doc(contactId).delete();

      const snapshot = await firestore()
        .collection("contacts")
        .where("createdBy", "==", userID)
        .get();

      if (snapshot.empty) {
        dispatch({ type: "SET_USER_CONTACTS", payload: [] });
      } else {
        const contacts = snapshot.docs.map((doc: any) => ({
          ...doc.data(),
          id: doc.id,
        }));
        dispatch({ type: "SET_USER_CONTACTS", payload: contacts });
      }

      dispatch({ type: "IS_LOADER", payload: false });
      const customMessage = await getFirebaseErrorMessage(
        "Contact deleted successfully"
      );
      Toast.show({
        type: "success",
        text1: customMessage,
        position: "bottom",
      });
    } catch (error) {
      dispatch({ type: "IS_LOADER", payload: false });
      const errorMessage = await getFirebaseErrorMessage(
        (error as any).code || "Failed to delete contact"
      );
      Toast.show({
        type: "error",
        text1: errorMessage,
        position: "bottom",
      });
    }
  };

export const deleteScheduleById =
  (scheduleId: string, userId: string, isFromSchedules: boolean = false) =>
    async (dispatch: any) => {
      dispatch({ type: "IS_LOADER", payload: true });
      try {
        const scheduleRef = firestore().collection("schedules").doc(scheduleId);
        const scheduleDoc = await scheduleRef.get();

        if (scheduleDoc.exists) {
          const scheduleData = scheduleDoc.data();
          const propertyId = scheduleData?.propertyId;
          const agreedPrice = parseFloat(scheduleData?.agreedPrice || "0");

          await scheduleRef.delete();

          if (propertyId) {
            const propertyRef = firestore()
              .collection("properties")
              .doc(propertyId);
            const propertyDoc = await propertyRef.get();

            if (propertyDoc.exists) {
              const propertyData = propertyDoc.data();
              const currentRevenue = parseFloat(propertyData?.revenue || "0");
              const newRevenue = Math.max(0, currentRevenue - agreedPrice);

              await propertyRef.update({
                revenue: newRevenue,
              });

              const updatedPropertyDoc = await propertyRef.get();
              const updatedProperty = {
                ...updatedPropertyDoc.data(),
                id: updatedPropertyDoc.id,
              };
              dispatch({ type: "SET_PROPERTY", payload: updatedProperty });
            }
          }

          const userSchedulesSnapshot = await firestore()
            .collection("schedules")
            .where("createdBy", "==", userId)
            .get();

          const updatedSchedules = userSchedulesSnapshot.docs
            .map((doc: any) => ({ id: doc.id, ...doc.data() }))
            .filter((schedule: any) => schedule.id !== scheduleId);

          dispatch({
            type: "SET_USER_SCHEDULES",
            payload: updatedSchedules,
          });

          const successMessage = await getFirebaseErrorMessage(
            "Booking cancelled successfully"
          );
          Toast.show({
            type: "success",
            text1: successMessage,
            position: "bottom",
          });
        }
      } catch (error) {
        console.error("Error deleting schedule:", error);
        const errorMessage = await getFirebaseErrorMessage(
          "Failed to cancel booking"
        );
        Toast.show({
          type: "error",
          text1: errorMessage,
          position: "bottom",
        });
      } finally {
        dispatch({ type: "IS_LOADER", payload: false });
      }
    };

export const fetchAllSchedules = () => async (dispatch: any) => {
  try {
    dispatch({ type: "IS_LOADER", payload: true });

    const snapshot = await firestore()
      .collection("schedules")
      .get();

    if (snapshot.empty) {
      dispatch({ type: "SET_USER_SCHEDULES", payload: [] });
    } else {
      // First map raw schedules
      const rawSchedules = snapshot.docs.map((doc: any) => ({
        ...doc.data(),
        id: doc.id,
      }));

      // Collect unique creator userIds
      const creatorIds = Array.from(
        new Set(
          rawSchedules
            .map((s: any) => s.createdBy)
            .filter((id: any) => typeof id === "string" && id.length > 0)
        )
      );

      let userMap: Record<string, any> = {};

      if (creatorIds.length > 0) {
        try {
          const userDocs = await Promise.all(
            creatorIds.map((id) =>
              firestore().collection("users").doc(id).get()
            )
          );

          userDocs.forEach((doc: any) => {
            if (doc.exists) {
              const data = doc.data();
              const key = data?.userId || doc.id;
              userMap[key] = data;
            }
          });
        } catch (e) {
          console.warn("Failed to enrich schedules with user data:", e);
        }
      }

      const schedules = rawSchedules.map((s: any) => {
        const creator = s.createdBy ? userMap[s.createdBy] : null;
        const createdByName =
          creator?.agencyName || creator?.ownerName || "";
        const createdByEmail = creator?.email || "";

        return {
          ...s,
          createdByName,
          createdByEmail,
        };
      });

      dispatch({ type: "SET_USER_SCHEDULES", payload: schedules });
    }
    dispatch({ type: "IS_LOADER", payload: false });
  } catch (error) {
    console.log(error, "fetchAllSchedules_error");
    dispatch({ type: "IS_LOADER", payload: false });
    const errorMessage = await getFirebaseErrorMessage((error as any).code);
    Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
  }
};

export const fetchAllContacts = () => async (dispatch: any) => {
  try {
    dispatch({ type: "IS_LOADER", payload: true });

    const snapshot = await firestore().collection("contacts").get();

    if (snapshot.empty) {
      dispatch({ type: "SET_USER_CONTACTS", payload: [] });
    } else {
      // First map raw contacts
      const rawContacts = snapshot.docs.map((doc: any) => ({
        ...doc.data(),
        id: doc.id,
      }));

      // Collect unique creator userIds
      const creatorIds = Array.from(
        new Set(
          rawContacts
            .map((c: any) => c.createdBy)
            .filter((id: any) => typeof id === "string" && id.length > 0)
        )
      );

      let userMap: Record<string, any> = {};

      if (creatorIds.length > 0) {
        try {
          const userDocs = await Promise.all(
            creatorIds.map((id) =>
              firestore().collection("users").doc(id).get()
            )
          );

          userDocs.forEach((doc: any) => {
            if (doc.exists) {
              const data = doc.data();
              const key = data?.userId || doc.id;
              userMap[key] = data;
            }
          });
        } catch (e) {
          console.warn("Failed to enrich contacts with user data:", e);
        }
      }

      const contacts = rawContacts.map((c: any) => {
        const creator = c.createdBy ? userMap[c.createdBy] : null;
        const createdByName =
          creator?.agencyName || creator?.ownerName || "";
        const createdByEmail = creator?.email || "";

        return {
          ...c,
          createdByName,
          createdByEmail,
        };
      });

      dispatch({ type: "SET_USER_CONTACTS", payload: contacts });
    }
    dispatch({ type: "IS_LOADER", payload: false });
  } catch (error) {
    console.log(error, "fetchAllContacts_error");
    dispatch({ type: "IS_LOADER", payload: false });
    const errorMessage = await getFirebaseErrorMessage((error as any).code);
    Toast.show({ type: "error", text1: errorMessage, position: "bottom" });
  }
};


export const isLocationSet =
  (isLocationAvailable?: boolean, loc?: object): any =>
    async (dispatch: Dispatch) => {
      dispatch({ type: 'IS_LOCATION', payload: isLocationAvailable });
      dispatch({ type: 'SAVED_COORDS', payload: loc });
    };
