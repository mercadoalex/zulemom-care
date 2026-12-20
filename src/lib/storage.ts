import { uploadData } from 'aws-amplify/storage';

/** Saves a file in the signed-in user's folder (`<folder>/<identityId>/<fileName>`) and returns its key. */
export type UploadFn = (folder: 'family-voices' | 'family-photos' | 'medication-photos' | 'elder-photos' | 'prescriptions', fileName: string, data: Blob, contentType: string) => Promise<string>;

let override: UploadFn | undefined;

/** Demo mode only: keep files in the browser instead of S3. */
export const setUploadOverride = (fn: UploadFn) => {
  override = fn;
};

export const uploadUserFile: UploadFn = async (folder, fileName, data, contentType) => {
  if (override) return override(folder, fileName, data, contentType);
  const { path } = await uploadData({
    path: ({ identityId }) => `${folder}/${identityId}/${fileName}`,
    data,
    options: { contentType },
  }).result;
  return path;
};
