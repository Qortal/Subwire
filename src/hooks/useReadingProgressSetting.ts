import { readingProgressByAddressAtom } from '../state/global/reader';
import { isBoolean, useAccountPreference } from './useAccountPreference';

/** Whether this account shows the reading progress bar (on by default). */
export const useReadingProgressSetting = () =>
  useAccountPreference(readingProgressByAddressAtom, true, isBoolean);
