import { showError } from 'qapp-core';
import { useMediaInfo } from './useMediaInfo';

const getFileExtension = (file: File): string => {
  const lastDot = file.name.lastIndexOf('.');
  if (lastDot === -1) return '';
  return file.name.substring(lastDot + 1).toLowerCase();
};

/**
 * Returns a check for video files that can't be played on Qortal
 * (HEVC codec or MKV container). It shows an error and resolves to false
 * for those files, and resolves to true otherwise.
 */
export function useVideoSupportCheck() {
  const { isHEVC } = useMediaInfo();

  return async (file: File): Promise<boolean> => {
    const notSupportedCodec = await isHEVC(file);
    const isMKV = getFileExtension(file) === 'mkv';

    if (notSupportedCodec) {
      showError(`${file.name} uses the unsupported encoding: HEVC`);
    }
    if (isMKV) {
      showError(`${file.name} uses the unsupported file container: MKV`);
    }
    return !notSupportedCodec && !isMKV;
  };
}
