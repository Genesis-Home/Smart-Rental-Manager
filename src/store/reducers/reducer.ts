import { Action, State } from "../../types/types";

const initState: State = {
  isLoader: false,
  user: {},
  isLocation: false,
  savedCords: [],
  isError: false,
  properties: [],
  property: null,
  contacts: [],
  userProperties: [],
  schedules: [],
  userPropertySchedules: [],
  notifications: [],
  entitlement: null,
  entitlementLoaded: false,
  isAdmin: false,
  upgradePrompt: { visible: false, reason: null },
};

const reducer = (state = initState, action: Action): State => {
  switch (action.type) {
    case "IS_LOADER":
      return {
        ...state,
        isLoader: action.payload,
      };
    case "SET_USER":
      return {
        ...state,
        user: action.payload,
      };
    case "IS_LOCATION":
      return {
        ...state,
        isLocation: action.payload,
      };
    case "SAVED_COORDS":
      return {
        ...state,
        savedCords: action.payload,
      };
    case "SET_PROPERTIES":
      return {
        ...state,
        properties: action.payload,
      };
    case "SET_USER_CONTACTS":
      return {
        ...state,
        contacts: action.payload,
      };
    case "SET_USER_PROPERTIES":
      return {
        ...state,
        userProperties: action.payload,
      };
    case "SET_USER_SCHEDULES":
      return {
        ...state,
        schedules: action.payload,
      };
    case "SET_USER_PROPERTY_SCHEDULES":
      return {
        ...state,
        userPropertySchedules: action.payload,
      };
    case "SET_PROPERTY":
      return {
        ...state,
        property: action.payload,
      };
    case "SET_NOTIFICATIONS":
      return {
        ...state,
        notifications: action.payload,
      };
    case "SET_ENTITLEMENT":
      return {
        ...state,
        entitlement: action.payload,
        entitlementLoaded: true,
      };
    case "CLEAR_ENTITLEMENT":
      return {
        ...state,
        entitlement: null,
        entitlementLoaded: false,
        isAdmin: false,
        upgradePrompt: { visible: false, reason: null },
      };
    case "SET_IS_ADMIN":
      return {
        ...state,
        isAdmin: action.payload,
      };
    case "SHOW_UPGRADE_PROMPT":
      return {
        ...state,
        upgradePrompt: { visible: true, reason: action.payload ?? "GENERIC" },
      };
    case "HIDE_UPGRADE_PROMPT":
      return {
        ...state,
        upgradePrompt: { visible: false, reason: null },
      };
    default:
      return state;
  }
};

export default reducer;
