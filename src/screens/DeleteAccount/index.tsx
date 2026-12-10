import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import auth from "@react-native-firebase/auth";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import Header from "../../components/Header";
import FormInput from "../../components/FormInput";
import CTAButton1 from "../../components/CTA_BUTTON1";
import Colors from "../../utilities/constants/colors";
import { Typography } from "../../utilities/constants/constant.style";
import { deleteItem } from "../../services/assynsStorage";
import { callFunction } from "../../services/subscription/functionsClient";
import { openManageSubscription } from "../../services/subscription/billing";
import { usePlan } from "../../services/subscription/usePlan";

const WRONG_PASSWORD_CODES = [
  "auth/wrong-password",
  "auth/invalid-credential",
  "auth/invalid-login-credentials",
];

/**
 * Deletes the account and all of its data (Google Play requirement).
 * The password is confirmed first; the deleteAccount Cloud Function does
 * the deletion, because clients may not delete bookings or entitlements.
 */
const DeleteAccount: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { entitlement } = usePlan();

  const [password, setPassword] = useState("");
  const [secure, setSecure] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const hasRenewingSubscription =
    entitlement?.plan === "pro" &&
    entitlement?.platform === "google_play" &&
    entitlement?.autoRenewing === true;

  const askConfirm = () => {
    if (!password) {
      setError(t("account.passwordRequired"));
      return;
    }
    setError(undefined);
    setShowConfirm(true);
  };

  const deleteNow = async () => {
    setShowConfirm(false);
    const user = auth().currentUser;
    if (!user?.email || deleting) return;
    setDeleting(true);
    try {
      const credential = auth.EmailAuthProvider.credential(user.email, password);
      await user.reauthenticateWithCredential(credential);
      // Fresh token with a new sign-in time; the function checks it.
      await user.getIdToken(true);
      await callFunction("deleteAccount", {});

      // The account no longer exists on the server; clear the local session.
      await auth().signOut().catch(() => undefined);
      deleteItem("user");
      Toast.show({ type: "success", text1: t("account.deleted"), position: "bottom" });
      navigation.reset({ index: 0, routes: [{ name: "Signin" }] });
    } catch (e: any) {
      console.warn("deleteAccount", e?.code, e?.message);
      const code = String(e?.code ?? "");
      if (WRONG_PASSWORD_CODES.includes(code)) {
        setError(t("account.wrongPassword"));
      } else if (code === "auth/too-many-requests") {
        setError(t("account.tooManyAttempts"));
      } else {
        Toast.show({ type: "error", text1: t("account.failed"), position: "bottom" });
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header title={t("account.deleteTitle")} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 30 }}
      >
        <View style={styles.dangerCard}>
          <MaterialCommunityIcons name="alert-outline" size={24} color={Colors.Error_Red} />
          <Text style={styles.dangerText}>{t("account.deleteIntro")}</Text>
        </View>

        <Text style={styles.sectionTitle}>{t("account.deleteWhat")}</Text>
        <Text style={styles.body}>{t("account.deleteItems")}</Text>

        {hasRenewingSubscription && (
          <View style={styles.subCard}>
            <Text style={styles.body}>{t("account.subscriptionWarning")}</Text>
            <TouchableOpacity activeOpacity={0.8} onPress={() => openManageSubscription()}>
              <Text style={styles.link}>{t("account.manageSubscription")}</Text>
            </TouchableOpacity>
          </View>
        )}

        <FormInput
          label={t("account.passwordLabel")}
          placeholder={t("account.passwordPlaceholder")}
          value={password}
          onChangeText={(v: string) => {
            setPassword(v);
            if (error) setError(undefined);
          }}
          secureTextEntry={secure}
          showToggle
          onToggleSecure={() => setSecure(!secure)}
          autoCapitalize="none"
          autoCorrect={false}
          error={error}
        />

        <View style={{ marginTop: 20 }}>
          <CTAButton1
            title={t("account.deleteButton")}
            submitHandler={askConfirm}
            isLoading={deleting}
            backgroundColor={Colors.Error_Red}
            borderColor={Colors.Error_Red}
          />
        </View>
      </ScrollView>

      <Modal
        transparent
        visible={showConfirm}
        animationType="fade"
        onRequestClose={() => setShowConfirm(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>{t("account.confirmTitle")}</Text>
            <Text style={styles.modalText}>{t("account.confirmText")}</Text>
            <View style={styles.modalButtons}>
              <View style={{ flex: 1 }}>
                <CTAButton1
                  title={t("account.cancel")}
                  submitHandler={() => setShowConfirm(false)}
                  isLoading={false}
                  btnStyle={{ height: 40 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <CTAButton1
                  title={t("account.confirm")}
                  submitHandler={deleteNow}
                  isLoading={false}
                  backgroundColor={Colors.Error_Red}
                  borderColor={Colors.Error_Red}
                  btnStyle={{ height: 40 }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

export default DeleteAccount;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
    marginHorizontal: "5%",
  },
  dangerCard: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: "#FDEEED",
    borderRadius: 8,
    padding: 14,
    marginBottom: 20,
  },
  dangerText: {
    flex: 1,
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
    lineHeight: 20,
  },
  sectionTitle: {
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
    marginBottom: 6,
  },
  body: {
    ...Typography.f_14_nunito_medium,
    color: Colors.DARK_GRAY,
    lineHeight: 20,
  },
  subCard: {
    borderWidth: 1,
    borderColor: Colors.Neutral_01,
    borderRadius: 8,
    padding: 14,
    marginTop: 16,
    gap: 10,
  },
  link: {
    ...Typography.f_14_nunito_bold,
    color: Colors.Primary_01,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  modalContainer: {
    backgroundColor: Colors.white,
    padding: 20,
    borderRadius: 10,
    width: "85%",
  },
  modalTitle: {
    ...Typography.f_16_nunito_bold,
    color: Colors.DARK_GREEN,
    marginBottom: 8,
  },
  modalText: {
    ...Typography.f_14_nunito_medium,
    color: Colors.DARK_GRAY,
    lineHeight: 20,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
  },
});
