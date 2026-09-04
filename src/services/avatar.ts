import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';

import { getSetting, SETTING_AVATAR_URI, setSetting } from '@/db/repositories/settings';

const AVATAR_FILE_NAME = 'avatar.jpg';

function avatarFile(): File {
  return new File(Paths.document, AVATAR_FILE_NAME);
}

function avatarDirectory(): Directory {
  return new Directory(Paths.document);
}

export async function getAvatarUri(): Promise<string | null> {
  const stored = await getSetting(SETTING_AVATAR_URI);
  if (!stored) return null;
  const file = new File(stored);
  if (!file.exists) {
    return null;
  }
  return stored;
}

async function persistAvatar(sourceUri: string): Promise<string> {
  const dir = avatarDirectory();
  if (!dir.exists) {
    dir.create({ idempotent: true });
  }
  const source = new File(sourceUri);
  const dest = avatarFile();
  if (dest.exists) {
    dest.delete();
  }
  await source.copy(dest);
  await setSetting(SETTING_AVATAR_URI, dest.uri);
  return dest.uri;
}

export async function removeAvatar(): Promise<void> {
  const dest = avatarFile();
  if (dest.exists) {
    try {
      dest.delete();
    } catch {}
  }
  await setSetting(SETTING_AVATAR_URI, '');
}

async function requestLibraryPermission(): Promise<boolean> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return status === 'granted';
}

async function requestCameraPermission(): Promise<boolean> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  return status === 'granted';
}

export async function pickAvatarFromLibrary(): Promise<string | null> {
  const ok = await requestLibraryPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  return persistAvatar(asset.uri);
}

export async function takeAvatarPhoto(): Promise<string | null> {
  const ok = await requestCameraPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  return persistAvatar(asset.uri);
}
