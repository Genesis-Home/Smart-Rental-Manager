import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import moment from "moment";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import Header from "../../components/Header";
import CTAButton1 from "../../components/CTA_BUTTON1";
import Colors from "../../utilities/constants/colors";
import { Typography } from "../../utilities/constants/constant.style";
import { usePlan } from "../../services/subscription/usePlan";
import { savingsPercent } from "../../services/subscription/plan";
import {
  buyProPlan,
  isBillingSupported,
  loadProPlans,
  onPurchaseStatus,
  openManageSubscription,
  ProPlanOption,
  PurchaseStatus,
  restorePurchases,
} from "../../services/subscription/billing";

/** Per-month price string from Google's price, formatted in the store currency. */
function perMonthLabel(plan: ProPlanOption): string | null {
  if (!plan.months || plan.months <= 1 || !plan.priceMicros) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: plan.currency,
    }).format(plan.priceMicros / 1e6 / plan.months);
  } catch {
    return null;
  }
}

const Subscription: React.FC = () => {
  const { t } = useTranslation();
  const { loaded, plan, entitlement, trialDaysLeft, isAdmin } = usePlan();

  const [plans, setPlans] = useState<ProPlanOption[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<PurchaseStatus>({ state: "idle" });
  const [restoring, setRestoring] = useState(false);

  const proActive = plan === "pro";
  const supported = isBillingSupported();

  const fetchPlans = useCallback(async () => {
    if (!supported) {
      setLoadingPlans(false);
      return;
    }
    setLoadingPlans(true);
    setPlansError(false);
    try {
      const result = await loadProPlans();
      setPlans(result);
      setPlansError(result.length === 0);
      setSelected((current) => current ?? result[result.length - 1]?.basePlanId ?? null);
    } catch (error) {
      console.warn("loadProPlans", error);
      setPlansError(true);
    } finally {
      setLoadingPlans(false);
    }
  }, [supported]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  useEffect(
    () =>
      onPurchaseStatus((next) => {
        setStatus(next);
        if (next.state === "success") {
          Toast.show({ type: "success", text1: t("plans.purchaseSuccess"), position: "bottom" });
        } else if (next.state === "cancelled") {
          Toast.show({ type: "info", text1: t("plans.purchaseCancelled"), position: "bottom" });
        } else if (next.state === "error") {
          const foreign = next.code === "permission-denied" || next.code === "already-exists";
          Toast.show({
            type: "error",
            text1: foreign ? t("plans.purchaseOtherAccount") : t("plans.purchaseError"),
            position: "bottom",
          });
        }
      }),
    [t]
  );

  const monthly = useMemo(() => plans.find((p) => p.months === 1), [plans]);
  const busy = status.state === "purchasing" || status.state === "verifying" || restoring;
  const selectedPlan = plans.find((p) => p.basePlanId === selected) ?? null;

  const handleBuy = async () => {
    if (!selectedPlan || busy) return;
    if (!entitlement?.accountHash) {
      Toast.show({ type: "error", text1: t("plans.purchaseError"), position: "bottom" });
      return;
    }
    await buyProPlan(selectedPlan, entitlement.accountHash);
  };

  const handleRestore = async () => {
    if (busy) return;
    setRestoring(true);
    try {
      const { restored, foreign } = await restorePurchases();
      if (restored > 0) {
        Toast.show({ type: "success", text1: t("plans.restoreDone"), position: "bottom" });
      } else if (foreign > 0) {
        Toast.show({ type: "error", text1: t("plans.purchaseOtherAccount"), position: "bottom" });
      } else {
        Toast.show({ type: "info", text1: t("plans.restoreNone"), position: "bottom" });
      }
    } catch (error) {
      console.warn("restorePurchases", error);
      Toast.show({ type: "error", text1: t("plans.purchaseError"), position: "bottom" });
    } finally {
      setRestoring(false);
    }
  };

  const periodLabel = (p: ProPlanOption) =>
    p.months && [1, 3, 6, 12].includes(p.months) ? t(`plans.period_${p.months}`) : p.billingPeriod;

  const formatDate = (ms: number | null) => (ms ? moment(ms).format("D MMM YYYY") : "");

  const renderStatusCard = () => {
    if (!loaded) return null;
    if (isAdmin) return null;
    if (proActive) {
      const inGrace = entitlement?.proStatus === "in_grace_period";
      const renews = entitlement?.autoRenewing !== false && !inGrace;
      return (
        <View style={[styles.statusCard, styles.statusPro]}>
          <MaterialCommunityIcons name="crown" size={22} color={Colors.Primary_01} />
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>{t("plans.proActive")}</Text>
            <Text style={styles.statusText}>
              {renews
                ? t("plans.proUntil", { date: formatDate(entitlement?.proExpiry ?? null) })
                : t("plans.proEndsOn", { date: formatDate(entitlement?.proExpiry ?? null) })}
            </Text>
            {inGrace && <Text style={styles.warning}>{t("plans.proGrace")}</Text>}
          </View>
        </View>
      );
    }
    if (plan === "trial") {
      return (
        <View style={[styles.statusCard, styles.statusPro]}>
          <MaterialCommunityIcons name="gift-outline" size={22} color={Colors.Primary_01} />
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>
              {trialDaysLeft === 1
                ? t("plans.trialBadgeOne", { days: trialDaysLeft })
                : t("plans.trialBadge", { days: trialDaysLeft })}
            </Text>
            <Text style={styles.statusText}>{t("plans.trialInfo")}</Text>
          </View>
        </View>
      );
    }
    return (
      <View style={[styles.statusCard, styles.statusFree]}>
        <MaterialCommunityIcons name="lock-outline" size={22} color={Colors.DARK_GREEN} />
        <View style={{ flex: 1 }}>
          <Text style={styles.statusTitle}>{t("plans.currentPlanFree")}</Text>
          <Text style={styles.statusText}>{t("plans.freeInfo")}</Text>
          {entitlement?.proStatus === "on_hold" && (
            <Text style={styles.warning}>{t("plans.proOnHold")}</Text>
          )}
        </View>
      </View>
    );
  };

  const rows: Array<[string, string, string]> = [
    [t("plans.featureApartments"), t("plans.freeApartments"), t("plans.unlimited")],
    [t("plans.featureBookings"), t("plans.freeBookings"), t("plans.unlimited")],
    [t("plans.featureEdit"), t("plans.freeEdit"), t("plans.allApartments")],
    [t("plans.featureContacts"), t("plans.freeContacts"), t("plans.unlimited")],
  ];

  const statusMessage =
    status.state === "purchasing"
      ? t("plans.purchasing")
      : status.state === "verifying"
      ? t("plans.verifying")
      : status.state === "pending"
      ? t("plans.pending")
      : null;

  return (
    <View style={styles.container}>
      <Header title={t("plans.subscription")} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {renderStatusCard()}

        {/* Free vs PRO */}
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHead]}>
            <Text style={[styles.cellFeature, styles.headText]}>{t("plans.comparisonFeature")}</Text>
            <Text style={[styles.cell, styles.headText]}>{t("plans.freeTitle")}</Text>
            <Text style={[styles.cell, styles.headText, { color: Colors.Primary_01 }]}>
              {t("plans.proTitle")}
            </Text>
          </View>
          {rows.map(([feature, free, pro]) => (
            <View key={feature} style={styles.tableRow}>
              <Text style={styles.cellFeature}>{feature}</Text>
              <Text style={styles.cell}>{free}</Text>
              <Text style={[styles.cell, styles.proCell]}>{pro}</Text>
            </View>
          ))}
        </View>

        {!supported ? (
          <Text style={styles.infoText}>{t("plans.notSupported")}</Text>
        ) : (
          <>
            {!proActive && (
              <>
                <Text style={styles.sectionTitle}>{t("plans.choosePlan")}</Text>
                {loadingPlans ? (
                  <View style={styles.center}>
                    <ActivityIndicator color={Colors.Primary_01} />
                    <Text style={styles.infoText}>{t("plans.loadingPlans")}</Text>
                  </View>
                ) : plansError ? (
                  <View style={styles.center}>
                    <Text style={styles.infoText}>{t("plans.plansUnavailable")}</Text>
                    <TouchableOpacity onPress={fetchPlans} activeOpacity={0.8}>
                      <Text style={styles.link}>{t("plans.retry")}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  plans.map((p) => {
                    const isSelected = p.basePlanId === selected;
                    const savings =
                      monthly && p.months
                        ? savingsPercent(p.priceMicros, p.months, monthly.priceMicros)
                        : null;
                    const perMonth = perMonthLabel(p);
                    return (
                      <TouchableOpacity
                        key={p.basePlanId}
                        activeOpacity={0.8}
                        onPress={() => setSelected(p.basePlanId)}
                        style={[styles.planOption, isSelected && styles.planSelected]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                      >
                        <MaterialCommunityIcons
                          name={isSelected ? "radiobox-marked" : "radiobox-blank"}
                          size={22}
                          color={isSelected ? Colors.Primary_01 : Colors.PLACE_HOLDER}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.planPeriod}>{periodLabel(p)}</Text>
                          {perMonth && (
                            <Text style={styles.planSub}>
                              {t("plans.perMonth", { price: perMonth })}
                            </Text>
                          )}
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={styles.planPrice}>{p.formattedPrice}</Text>
                          {savings ? (
                            <Text style={styles.savings}>
                              {t("plans.savePercent", { percent: savings })}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}

                {statusMessage && (
                  <View style={styles.statusLine}>
                    {status.state !== "pending" && (
                      <ActivityIndicator size="small" color={Colors.Primary_01} />
                    )}
                    <Text style={styles.infoText}>{statusMessage}</Text>
                  </View>
                )}

                <View style={styles.buttons}>
                  <CTAButton1
                    title={t("plans.buy")}
                    submitHandler={handleBuy}
                    isLoading={status.state === "purchasing" || status.state === "verifying"}
                    btnStyle={!selectedPlan || loadingPlans ? { opacity: 0.5 } : undefined}
                  />
                </View>
              </>
            )}

            <View style={styles.buttons}>
              <CTAButton1
                title={t("plans.restore")}
                submitHandler={handleRestore}
                isLoading={restoring}
                backgroundColor={Colors.white}
                textColor={Colors.Primary_01}
              />
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => openManageSubscription()}
                style={styles.manage}
              >
                <Text style={styles.link}>{t("plans.manage")}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.note}>{t("plans.autoRenewNote")}</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
};

export default Subscription;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
    marginHorizontal: "5%",
  },
  content: {
    paddingBottom: 40,
  },
  statusCard: {
    flexDirection: "row",
    gap: 10,
    borderRadius: 10,
    padding: 14,
    marginTop: 10,
    marginBottom: 16,
  },
  statusPro: {
    backgroundColor: "#E9F6F5",
  },
  statusFree: {
    backgroundColor: "#FFF4E5",
  },
  statusTitle: {
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
  },
  statusText: {
    ...Typography.f_12_nunito_medium,
    color: Colors.DARK_GRAY,
    marginTop: 2,
    lineHeight: 18,
  },
  warning: {
    ...Typography.f_12_nunito_bold,
    color: Colors.Error_Red,
    marginTop: 6,
  },
  table: {
    borderWidth: 1,
    borderColor: Colors.Neutral_01,
    borderRadius: 8,
    overflow: "hidden",
    marginBottom: 20,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: Colors.Neutral_01,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  tableHead: {
    backgroundColor: "#F5F7F6",
  },
  headText: {
    ...Typography.f_12_nunito_bold,
  },
  cellFeature: {
    ...Typography.f_12_nunito_medium,
    color: Colors.DARK_GREEN,
    flex: 1.2,
  },
  cell: {
    ...Typography.f_12_nunito_medium,
    color: Colors.DARK_GRAY,
    flex: 1,
    textAlign: "center",
  },
  proCell: {
    color: Colors.Primary_01,
    fontWeight: "700",
  },
  sectionTitle: {
    ...Typography.f_16_nunito_bold,
    color: Colors.DARK_GREEN,
    marginBottom: 10,
  },
  planOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.Neutral_01,
    borderRadius: 8,
    padding: 14,
    marginBottom: 10,
  },
  planSelected: {
    borderColor: Colors.Primary_01,
    backgroundColor: "#F2FAF9",
  },
  planPeriod: {
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
  },
  planSub: {
    ...Typography.f_12_nunito_medium,
    color: Colors.PLACE_HOLDER,
  },
  planPrice: {
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
  },
  savings: {
    ...Typography.f_12_nunito_bold,
    color: Colors.Primary_01,
  },
  center: {
    alignItems: "center",
    paddingVertical: 20,
    gap: 8,
  },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  infoText: {
    ...Typography.f_12_nunito_medium,
    color: Colors.DARK_GRAY,
    textAlign: "center",
    flexShrink: 1,
  },
  buttons: {
    gap: 10,
    marginTop: 12,
  },
  manage: {
    alignItems: "center",
    paddingVertical: 10,
  },
  link: {
    ...Typography.f_14_nunito_bold,
    color: Colors.Primary_01,
  },
  note: {
    ...Typography.f_12_nunito_medium,
    color: Colors.PLACE_HOLDER,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 18,
  },
});
