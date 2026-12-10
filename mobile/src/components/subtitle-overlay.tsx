import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/**
 * Draws the active subtitle line over the video. `getTime` returns the current playback time in
 * seconds; the line is re-evaluated several times a second so it stays in step between player updates.
 */
export function SubtitleOverlay({ active, getTime, textAt, fontScale = 1 }: {
  active: boolean;
  getTime: () => number;
  textAt: (time: number) => string;
  fontScale?: number;
}) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active) { setText(''); return; }
    const tick = () => setText((prev) => { const next = textAt(getTime()); return next === prev ? prev : next; });
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [active, getTime, textAt]);

  if (!active || !text) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Text style={[styles.text, { fontSize: 15 * fontScale, lineHeight: 21 * fontScale }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, bottom: 14, alignItems: 'center' },
  text: {
    color: '#fff', textAlign: 'center', fontWeight: '600', backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
    textShadowColor: '#000', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },
});
