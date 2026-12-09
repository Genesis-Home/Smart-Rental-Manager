import { useCallback, useMemo } from "react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { UpgradeReason } from "../../types/types";
import { PlanLimitError } from "./functionsClient";
import {
  canWriteBookingsIn,
  effectivePlan,
  hasPremium,
  reachedFreeBookingLimit,
  trialDaysLeft,
} from "./plan";

/**
 * Plan state + guards for screens. Guards return true when the action may
 * continue, otherwise they open the upgrade prompt and return false.
 * Until the entitlement has loaded nothing is blocked here (the server still
 * enforces every limit).
 */
export function usePlan() {
  const dispatch = useAppDispatch();
  const entitlement = useAppSelector((s) => s.reducer.entitlement);
  const loaded = useAppSelector((s) => s.reducer.entitlementLoaded);
  const isAdmin = useAppSelector((s) => s.reducer.isAdmin);
  const user = useAppSelector((s) => s.reducer.user);
  const schedules = useAppSelector((s) => s.reducer.schedules);

  const now = Date.now();
  const plan = effectivePlan(entitlement, now);
  const premium = !loaded || hasPremium(entitlement, isAdmin, now);
  const isFree = loaded && !premium;
  const selectedApartmentId = entitlement?.selectedApartmentId ?? null;

  const ownBookings = useMemo(
    () => (schedules ?? []).filter((s: any) => s?.createdBy === user?.userId),
    [schedules, user?.userId]
  );

  const showUpgrade = useCallback(
    (reason: UpgradeReason) => dispatch({ type: "SHOW_UPGRADE_PROMPT", payload: reason }),
    [dispatch]
  );

  const requirePremium = useCallback(
    (reason: UpgradeReason): boolean => {
      if (!isFree) return true;
      showUpgrade(reason);
      return false;
    },
    [isFree, showUpgrade]
  );

  /** Edit / delete bookings of an apartment. */
  const requireBookingAccess = useCallback(
    (apartmentId?: string | null): boolean => {
      if (!isFree) return true;
      if (!selectedApartmentId) {
        showUpgrade("SELECT_APARTMENT");
        return false;
      }
      if (apartmentId && !canWriteBookingsIn(entitlement, apartmentId, isAdmin)) {
        showUpgrade("APARTMENT_LOCKED");
        return false;
      }
      return true;
    },
    [isFree, selectedApartmentId, entitlement, isAdmin, showUpgrade]
  );

  /** Create a new booking (optionally in a known apartment). */
  const requireNewBooking = useCallback(
    (apartmentId?: string | null): boolean => {
      if (!requireBookingAccess(apartmentId)) return false;
      if (isFree && reachedFreeBookingLimit(entitlement, ownBookings, isAdmin)) {
        showUpgrade("ACTIVE_BOOKING_LIMIT");
        return false;
      }
      return true;
    },
    [requireBookingAccess, isFree, entitlement, ownBookings, isAdmin]
  );

  return {
    loaded,
    entitlement,
    plan,
    isAdmin,
    premium,
    isFree,
    selectedApartmentId,
    trialDaysLeft: trialDaysLeft(entitlement, now),
    canWriteBookingsIn: (apartmentId?: string | null) =>
      !isFree || canWriteBookingsIn(entitlement, apartmentId, isAdmin),
    showUpgrade,
    requirePremium,
    requireBookingAccess,
    requireNewBooking,
  };
}

/**
 * Shows the upgrade prompt for plan-limit errors from Cloud Functions or
 * Firestore Rules. Returns true if the error was handled.
 */
export function handlePlanError(
  error: any,
  dispatch: (action: { type: string; payload?: any }) => void,
  fallbackReason: UpgradeReason = "GENERIC"
): boolean {
  if (error instanceof PlanLimitError) {
    dispatch({ type: "SHOW_UPGRADE_PROMPT", payload: error.reason });
    return true;
  }
  // Firestore Rules rejection (e.g. trial ended while the screen was open)
  if (error?.code === "firestore/permission-denied") {
    dispatch({ type: "SHOW_UPGRADE_PROMPT", payload: fallbackReason });
    return true;
  }
  return false;
}
