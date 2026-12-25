import { create } from 'zustand';

/**
 * What each user can switch on/off in Settings, saved on this device.
 * - Sections (groups / categories / budgets) are off by default to keep the app as simple as the
 *   sheet it replaced; turning one off only hides its pages and widgets — no data is deleted.
 * - Shortcuts (UPI Lite, cash withdrawal, quick entry row, quick buttons) are on by default.
 */
export type Feature =
  | 'groups' | 'categories' | 'budgets'
  | 'upiButton' | 'cashButton' | 'quickEntry' | 'quickButtons' | 'dailySummary' | 'udhaar';
export type Features = Record<Feature, boolean>;

const STORAGE_KEY = 'em_features';
const DEFAULTS: Features = {
  groups: false, categories: false, budgets: false,
  upiButton: true, cashButton: true, quickEntry: true, quickButtons: true, dailySummary: true, udhaar: true,
};

/** Non on/off preferences. */
export interface Prefs {
  /** Account picked first for new entries ('' = first account / the filtered one). */
  defaultAccountId: string;
}
const PREFS_KEY = 'em_prefs';
const PREF_DEFAULTS: Prefs = { defaultAccountId: '' };

function loadJson<T>(key: string, defaults: T): T {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return defaults;
  }
}

interface FeatureState {
  features: Features;
  prefs: Prefs;
  setFeature: (f: Feature, on: boolean) => void;
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void;
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  features: loadJson(STORAGE_KEY, DEFAULTS),
  prefs: loadJson(PREFS_KEY, PREF_DEFAULTS),
  setFeature: (f, on) => {
    const features = { ...get().features, [f]: on };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(features));
    set({ features });
  },
  setPref: (k, v) => {
    const prefs = { ...get().prefs, [k]: v };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    set({ prefs });
  },
}));

/** Shorthand: const { groups, categories, budgets } = useFeatures(); */
export const useFeatures = () => useFeatureStore((s) => s.features);
export const usePrefs = () => useFeatureStore((s) => s.prefs);
