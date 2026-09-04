import { Image, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  name: string | null;
  imageUri?: string | null;
  size?: number;
  onPress: () => void;
};

export function AvatarButton({ name, imageUri, size = 32, onPress }: Props) {
  const theme = useTheme();
  const initial = name?.trim().charAt(0).toUpperCase() ?? '·';
  const radius = size / 2;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      style={({ pressed }) => [
        styles.avatar,
        { width: size, height: size, borderRadius: radius, backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
      ]}>
      {imageUri ? (
        <Image source={{ uri: imageUri }} style={{ width: size, height: size, borderRadius: radius }} />
      ) : (
        <ThemedText type="smallBold" themeColor="textSecondary">
          {initial}
        </ThemedText>
      )}
      {imageUri ? <View pointerEvents="none" style={[styles.border, { borderRadius: radius, borderColor: theme.border }]} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  border: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: StyleSheet.hairlineWidth },
});
