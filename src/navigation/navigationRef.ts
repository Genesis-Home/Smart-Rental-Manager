import { createNavigationContainerRef } from "@react-navigation/native";
import { RootStackParamList } from "../types/types";

/** Lets components outside screens (e.g. the global upgrade prompt) navigate. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
