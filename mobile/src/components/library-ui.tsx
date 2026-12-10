import type { ReactNode } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';

export const useLibraryStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { padding: 16, gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  segments: { gap: 8, paddingRight: 16 },
  heading: { color: c.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.7 },
  label: { color: c.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  body: { color: c.sub, fontSize: 15, lineHeight: 21 },
  error: { color: c.red, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },
  row: { backgroundColor: c.frosted, padding: 16, gap: 10, borderRadius: radius.card, borderWidth: 1, borderColor: c.hairline },
  button: {
    backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline, borderRadius: 999,
    minHeight: 40, paddingHorizontal: 16, paddingVertical: 8, justifyContent: 'center',
  },
  selected: { backgroundColor: c.primary, borderColor: c.primary },
  selectedText: { color: c.onPrimary },
  buttonText: { color: c.text, fontSize: 14, fontWeight: '600' },
  danger: { color: c.red },
  field: { gap: 6 },
  input: {
    color: c.text, backgroundColor: c.elevated, borderColor: c.hairlineStrong, borderWidth: 1,
    borderRadius: 14, minHeight: 46, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16,
  },
}));

export function Action({ label, onPress, selected, danger }: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  danger?: boolean;
}) {
  const styles = useLibraryStyles();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={[styles.button, selected && styles.selected]}
    >
      <Text style={[styles.buttonText, selected && styles.selectedText, danger && styles.danger]}>{label}</Text>
    </PressScale>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const styles = useLibraryStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.tertiary} style={styles.input} {...props} />
    </View>
  );
}

export function Row({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  const styles = useLibraryStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{title}</Text>
      {detail ? <Text style={styles.body}>{detail}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}
