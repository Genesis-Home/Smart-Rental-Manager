import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import FastImage from "react-native-fast-image";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import Header from "../../components/Header";
import CTAButton1 from "../../components/CTA_BUTTON1";
import Colors from "../../utilities/constants/colors";
import Images from "../../assets/images";
import { Typography } from "../../utilities/constants/constant.style";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchPropertiesByUserID } from "../../store/actions/action";
import { callFunction } from "../../services/subscription/functionsClient";
import { usePlan } from "../../services/subscription/usePlan";
import { Property } from "../../types/types";

/**
 * Free plan: choose the one apartment in which bookings can still be
 * created and edited. Can be changed freely.
 */
const SelectApartment: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.reducer.user);
  const properties: Property[] = useAppSelector((s) => s.reducer.userProperties);
  const { selectedApartmentId } = usePlan();

  const [choice, setChoice] = useState<string | null>(selectedApartmentId);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user?.userId && (!properties || properties.length === 0)) {
      dispatch(fetchPropertiesByUserID(user.userId));
    }
  }, [user?.userId]);

  useEffect(() => {
    setChoice((current) => current ?? selectedApartmentId);
  }, [selectedApartmentId]);

  const save = async () => {
    if (!choice || saving) return;
    if (choice === selectedApartmentId) {
      navigation.goBack();
      return;
    }
    setSaving(true);
    try {
      await callFunction("setSelectedApartment", { apartmentId: choice });
      Toast.show({ type: "success", text1: t("plans.selectApartmentSaved"), position: "bottom" });
      navigation.goBack();
    } catch (error) {
      console.warn("setSelectedApartment", error);
      Toast.show({ type: "error", text1: t("plans.selectApartmentFailed"), position: "bottom" });
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }: { item: Property }) => {
    const isChosen = item.id === choice;
    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setChoice(item.id)}
        style={[styles.row, isChosen && styles.rowSelected]}
        accessibilityRole="radio"
        accessibilityState={{ selected: isChosen }}
      >
        <FastImage
          source={item.images?.[0] ? { uri: item.images[0] } : Images.NoPhoto}
          style={styles.thumb}
          resizeMode={FastImage.resizeMode.cover}
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          {!!item.location?.address && (
            <Text style={styles.address} numberOfLines={1}>
              {item.location.address}
            </Text>
          )}
        </View>
        <MaterialCommunityIcons
          name={isChosen ? "radiobox-marked" : "radiobox-blank"}
          size={22}
          color={isChosen ? Colors.Primary_01 : Colors.PLACE_HOLDER}
        />
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <Header title={t("plans.selectApartmentTitle")} />
      <Text style={styles.info}>{t("plans.selectApartmentInfo")}</Text>
      <FlatList
        data={properties}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingBottom: 20 }}
        ListEmptyComponent={<Text style={styles.empty}>{t("plans.noApartments")}</Text>}
      />
      <View style={styles.footer}>
        <CTAButton1
          title={t("plans.save")}
          submitHandler={save}
          isLoading={saving}
          btnStyle={!choice ? { opacity: 0.5 } : undefined}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.upgrade}
          onPress={() => navigation.navigate("Subscription")}
        >
          <Text style={styles.upgradeText}>{t("plans.upgradeCta")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default SelectApartment;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
    marginHorizontal: "5%",
  },
  info: {
    ...Typography.f_14_nunito_medium,
    color: Colors.DARK_GRAY,
    lineHeight: 20,
    marginBottom: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.Neutral_01,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  rowSelected: {
    borderColor: Colors.Primary_01,
    backgroundColor: "#F2FAF9",
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 6,
  },
  title: {
    ...Typography.f_14_nunito_bold,
    color: Colors.DARK_GREEN,
  },
  address: {
    ...Typography.f_12_nunito_medium,
    color: Colors.PLACE_HOLDER,
  },
  empty: {
    ...Typography.f_14_nunito_medium,
    color: Colors.PLACE_HOLDER,
    textAlign: "center",
    marginTop: 40,
  },
  footer: {
    paddingVertical: 16,
    gap: 6,
  },
  upgrade: {
    alignItems: "center",
    paddingVertical: 10,
  },
  upgradeText: {
    ...Typography.f_14_nunito_bold,
    color: Colors.Primary_01,
  },
});
