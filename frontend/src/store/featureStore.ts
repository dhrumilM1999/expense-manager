import { create } from 'zustand';

/**
 * Optional sections the user can switch on/off in Settings. Off by default to keep the
 * app as simple as the sheet it replaced; turning one off only hides its pages and widgets —
 * the underlying data (categories still get auto-assigned) is kept.
 */
export type Feature = 'groups' | 'categories' | 'budgets';
export type Features = Record<Feature, boolean>;

const STORAGE_KEY = 'em_features';
const DEFAULTS: Features = { groups: false, categories: false, budgets: false };

function load(): Features {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

interface FeatureState {
  features: Features;
  setFeature: (f: Feature, on: boolean) => void;
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  features: load(),
  setFeature: (f, on) => {
    const features = { ...get().features, [f]: on };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(features));
    set({ features });
  },
}));

/** Shorthand: const { groups, categories, budgets } = useFeatures(); */
export const useFeatures = () => useFeatureStore((s) => s.features);
