import React from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import Colors from "../../utilities/constants/colors";
import { Typography } from "../../utilities/constants/constant.style";
import CTAButton1 from "../CTA_BUTTON1";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { navigationRef } from "../../navigation/navigationRef";

/**
 * Global "Upgrade to PRO" prompt. Opened by dispatching
 * { type: "SHOW_UPGRADE_PROMPT", payload: reason } (see usePlan / handlePlanError).
 */
const UpgradePromptModal: React.FC = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { visible, reason } = useAppSelector((s) => s.reducer.upgradePrompt);

  const close = () => dispatch({ type: "HIDE_UPGRADE_PROMPT" });

  const goTo = (screen: "Subscription" | "SelectApartment") => {
    close();
    if (navigationRef.isReady()) {
      if (screen === "SelectApartment") {
        navigationRef.navigate("SelectApartment", { fromPrompt: true });
      } else {
        navigationRef.navigate("Subscription");
      }
    }
  };

  const needsSelection = reason === "SELECT_APARTMENT";

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <MaterialCommunityIcons name="crown" size={36} color={Colors.Primary_01} />
          <Text style={styles.title}>
            {needsSelection ? t("plans.selectApartmentTitle") : t("plans.upgradeTitle")}
          </Text>
          <Text style={styles.message}>{t(`plans.reason_${reason ?? "GENERIC"}`)}</Text>
          <View style={styles.buttons}>
            {needsSelection && (
              <CTAButton1
                title={t("plans.chooseApartment")}
                submitHandler={() => goTo("SelectApartment")}
                isLoading={false}
              />
            )}
            <CTAButton1
              title={t("plans.upgradeCta")}
              submitHandler={() => goTo("Subscription")}
              backgroundColor={needsSelection ? Colors.white : undefined}
              textColor={needsSelection ? Colors.Primary_01 : undefined}
              isLoading={false}
            />
            <TouchableOpacity onPress={close} style={styles.notNow} activeOpacity={0.8}>
              <Text style={styles.notNowText}>{t("plans.notNow")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default UpgradePromptModal;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    width: "85%",
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 20,
    alignItems: "center",
  },
  title: {
    ...Typography.f_17_nunito_bold,
    color: Colors.DARK_GREEN,
    marginTop: 8,
    textAlign: "center",
  },
  message: {
    ...Typography.f_14_nunito_medium,
    color: Colors.DARK_GRAY,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 20,
  },
  buttons: {
    width: "100%",
    gap: 10,
    marginTop: 20,
  },
  notNow: {
    alignItems: "center",
    paddingVertical: 8,
  },
  notNowText: {
    ...Typography.f_14_nunito_medium,
    color: Colors.PLACE_HOLDER,
  },
});
