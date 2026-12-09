import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import Colors from "../../utilities/constants/colors";
import { Typography } from "../../utilities/constants/constant.style";
import { RootStackParamList } from "../../types/types";
import { usePlan } from "../../services/subscription/usePlan";

/**
 * Compact plan status for the Home screen:
 * - trial: "Free trial: X days left"
 * - free: view-only notice + choose apartment / upgrade
 * - pro / admin / not loaded: nothing
 */
const PlanBanner: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { loaded, plan, isFree, isAdmin, trialDaysLeft, selectedApartmentId } = usePlan();

  if (!loaded || isAdmin) return null;

  if (plan === "trial") {
    return (
      <TouchableOpacity
        style={[styles.banner, styles.trial]}
        activeOpacity={0.8}
        onPress={() => navigation.navigate("Subscription")}
      >
        <MaterialCommunityIcons name="gift-outline" size={18} color={Colors.Primary_01} />
        <Text style={[styles.text, { color: Colors.Primary_01 }]}>
          {trialDaysLeft === 1
            ? t("plans.trialBadgeOne", { days: trialDaysLeft })
            : t("plans.trialBadge", { days: trialDaysLeft })}
        </Text>
      </TouchableOpacity>
    );
  }

  if (!isFree) return null;

  return (
    <View style={[styles.banner, styles.free]}>
      <MaterialCommunityIcons name="lock-outline" size={18} color={Colors.DARK_GREEN} />
      <Text style={styles.text}>
        {selectedApartmentId ? t("plans.freeBanner") : t("plans.freeBannerNoSelection")}
      </Text>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() =>
          selectedApartmentId
            ? navigation.navigate("Subscription")
            : navigation.navigate("SelectApartment", { fromPrompt: false })
        }
      >
        <Text style={styles.action}>
          {selectedApartmentId ? t("plans.upgradeCta") : t("plans.chooseApartment")}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export default PlanBanner;

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  trial: {
    backgroundColor: "#E9F6F5",
  },
  free: {
    backgroundColor: "#FFF4E5",
  },
  text: {
    ...Typography.f_12_nunito_medium,
    color: Colors.DARK_GREEN,
    flex: 1,
  },
  action: {
    ...Typography.f_12_nunito_bold,
    color: Colors.Primary_01,
  },
});
