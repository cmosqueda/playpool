import type { ReactNode } from 'react';
import { colors, radius } from '@/theme';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

export function Action({ label, onPress, selected, danger }: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, selected && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.buttonText, selected && styles.selectedText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.tertiary}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

export function Row({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{title}</Text>
      {detail ? <Text style={styles.body}>{detail}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 16, width: '100%', maxWidth: 700, alignSelf: 'center' },
  segments: { gap: 8, paddingRight: 16 },
  heading: { color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.7 },
  label: { color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  body: { color: colors.sub, fontSize: 15, lineHeight: 21 },
  error: { color: '#ffb2b0', fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },
  row: { backgroundColor: colors.frosted, padding: 16, gap: 10, borderRadius: radius.card, borderWidth: 1, borderColor: colors.hairline },
  button: {
    backgroundColor: colors.frosted, borderWidth: 1, borderColor: colors.hairline, borderRadius: 999,
    minHeight: 40, paddingHorizontal: 16, paddingVertical: 8, justifyContent: 'center',
  },
  selected: { backgroundColor: colors.white, borderColor: colors.white },
  selectedText: { color: colors.onWhite },
  pressed: { opacity: 0.7 },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  danger: { color: '#ffb2b0' },
  field: { gap: 6 },
  input: {
    color: colors.text, backgroundColor: colors.elevated, borderColor: colors.hairlineStrong, borderWidth: 1,
    borderRadius: 14, minHeight: 46, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16,
  },
});
