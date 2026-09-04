import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

type Props = { color: string };

const DOTS = [0, 1, 2];
const STAGGER_MS = 160;
const FADE_MS = 320;
const DIM = 0.25;

/**
 * Three pulsing dots. Work that is still in flight has no percentage to show
 * - only that it is still moving - so this is what a queued or summarizing
 * entry wears in place of a static icon.
 */
export function LoadingDots({ color }: Props) {
  const [values] = useState(() => DOTS.map(() => new Animated.Value(DIM)));

  useEffect(() => {
    const animations = values.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * STAGGER_MS),
          Animated.timing(value, { toValue: 1, duration: FADE_MS, useNativeDriver: true }),
          Animated.timing(value, { toValue: DIM, duration: FADE_MS, useNativeDriver: true }),
          Animated.delay((DOTS.length - 1 - index) * STAGGER_MS),
        ]),
      ),
    );

    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop());
  }, [values]);

  return (
    <View style={styles.row}>
      {values.map((value, index) => (
        <Animated.View
          key={index}
          style={[styles.dot, { backgroundColor: color, opacity: value }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
