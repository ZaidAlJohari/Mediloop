// Date and time fields with scrolling wheels (day · month · year, hour · minute), built in plain
// React Native so they work the same on web, iPhone and Android with no native module.
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { Button, Icon } from './primitives';
import { MotionPressable, useMotion } from './motion';
import { makeStyles, useTheme } from './theme';
import { clampDate, daysIn, formatDateValue, formatTimeValue, parseDateValue, parseTimeValue, range, wheelIndex, type DateParts, type TimeParts } from './date-picker-model';
import { formatDate, formatTime, monthName } from '@/lib/format-date';
import { tr } from '@/i18n';

const ITEM = 44, VISIBLE = 5;
const pad = (n: number) => String(n).padStart(2, '0');

function Wheel({ items, index, onChange, label }: { items: string[]; index: number; onChange: (i: number) => void; label: string }) {
  const s = useS();
  const ref = useRef<ScrollViewInstance>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settled = useRef(index);
  useEffect(() => {
    settled.current = index;
    ref.current?.scrollTo({ y: index * ITEM, animated: false });
  }, [index]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const select = (i: number) => {
    ref.current?.scrollTo({ y: i * ITEM, animated: true });
    if (i !== settled.current) { settled.current = i; onChange(i); }
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => select(wheelIndex(y, ITEM, items.length)), 120);
  };
  return <View style={s.wheel} accessible accessibilityRole="adjustable" accessibilityLabel={label}
    accessibilityValue={{ text: items[index] }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => select(Math.max(0, Math.min(items.length - 1, index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
    <View pointerEvents="none" style={s.band} />
    <ScrollView ref={ref} contentOffset={{ x: 0, y: index * ITEM }} onLayout={() => ref.current?.scrollTo({ y: settled.current * ITEM, animated: false })} showsVerticalScrollIndicator={false} snapToInterval={ITEM} decelerationRate="fast"
      scrollEventThrottle={16} onScroll={onScroll} contentContainerStyle={s.wheelContent} nestedScrollEnabled>
      {items.map((item, i) => <Pressable key={item + i} onPress={() => select(i)} style={s.item} importantForAccessibility="no">
        <Text numberOfLines={1} style={[s.itemText, i === index && s.itemActive]}>{item}</Text>
      </Pressable>)}
    </ScrollView>
  </View>;
}

type Common = { label: string; value: string | null; onChange: (value: string | null) => void; disabled?: boolean; optional?: boolean };

function PickerSheet({ open, title, onClose, onDone, onClear, children }: {
  open: boolean; title: string; onClose: () => void; onDone: () => void; onClear?: () => void; children: React.ReactNode;
}) {
  const s = useS(), { reduced } = useMotion();
  return <Modal visible={open} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <View style={s.backdrop}>
      <Pressable style={s.dismiss} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Cancel')} />
      <View style={s.sheet} accessibilityViewIsModal>
        <Text accessibilityRole="header" style={s.title}>{title}</Text>
        <View style={s.wheels}>{children}</View>
        <Button title={tr('Done')} icon="check" onPress={onDone} />
        <View style={s.row}>
          <View style={s.flex}><Button title={tr('Cancel')} secondary onPress={onClose} /></View>
          {!!onClear && <View style={s.flex}><Button title={tr('Clear')} secondary onPress={onClear} /></View>}
        </View>
      </View>
    </View>
  </Modal>;
}

function FieldButton({ label, text, placeholder, disabled, onPress }: { label: string; text: string | null; placeholder: string; disabled?: boolean; onPress: () => void }) {
  const s = useS(), t = useTheme();
  return <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <MotionPressable accessibilityRole="button" accessibilityLabel={tr('{field}: {option}', { field: label, option: text ?? placeholder })} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [s.input, (pressed || disabled) && s.dim]}>
      <Text style={[s.value, !text && s.placeholder]} numberOfLines={1}>{text ?? placeholder}</Text>
      <Icon name="chevron-down" size={18} color={t.color.accent} />
    </MotionPressable>
  </View>;
}

/** A calendar date ("YYYY-MM-DD"). Opens day · month · year wheels. */
export function DateField({ label, value, onChange, disabled, optional, minYear = 1900, maxYear = new Date().getFullYear() + 5, initial }: Common & { minYear?: number; maxYear?: number; initial?: string }) {
  const [open, setOpen] = useState(false);
  const fallback = (): DateParts => {
    const now = new Date();
    return clampDate(parseDateValue(initial) ?? { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() }, minYear, maxYear);
  };
  const [draft, setDraft] = useState<DateParts>(fallback);
  const show = () => { setDraft(clampDate(parseDateValue(value) ?? fallback(), minYear, maxYear)); setOpen(true); };
  const years = range(minYear, maxYear);
  const set = (next: DateParts) => setDraft(clampDate(next, minYear, maxYear));
  const parsed = parseDateValue(value);
  return <>
    <FieldButton label={label} text={parsed ? formatDate(formatDateValue(parsed)) : value?.trim() ? value : null}
      placeholder={tr('Choose a date')} disabled={disabled} onPress={show} />
    <PickerSheet open={open} title={label} onClose={() => setOpen(false)}
      onDone={() => { onChange(formatDateValue(draft)); setOpen(false); }}
      onClear={optional && value ? () => { onChange(null); setOpen(false); } : undefined}>
      <Wheel label={tr('Day')} items={range(1, daysIn(draft.y, draft.m)).map(String)} index={draft.d - 1} onChange={i => set({ ...draft, d: i + 1 })} />
      <Wheel label={tr('Month')} items={range(0, 11).map(monthName)} index={draft.m} onChange={i => set({ ...draft, m: i })} />
      <Wheel label={tr('Year')} items={years.map(String)} index={years.indexOf(draft.y)} onChange={i => set({ ...draft, y: years[i] })} />
    </PickerSheet>
  </>;
}

/** A local time ("HH:MM", or "HH:MM:00" with seconds). Opens hour · minute wheels. */
export function TimeField({ label, value, onChange, disabled, optional, seconds = false }: Common & { seconds?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TimeParts>({ h: 9, mi: 0 });
  const show = () => {
    const now = new Date();
    setDraft(parseTimeValue(value) ?? { h: now.getHours(), mi: now.getMinutes() });
    setOpen(true);
  };
  const parsed = parseTimeValue(value);
  const display = parsed ? formatTime(new Date(2000, 0, 1, parsed.h, parsed.mi)) : null;
  return <>
    <FieldButton label={label} text={display} placeholder={tr('Choose a time')} disabled={disabled} onPress={show} />
    <PickerSheet open={open} title={label} onClose={() => setOpen(false)}
      onDone={() => { onChange(formatTimeValue(draft, seconds)); setOpen(false); }}
      onClear={optional && value ? () => { onChange(null); setOpen(false); } : undefined}>
      <Wheel label={tr('Hour')} items={range(0, 23).map(pad)} index={draft.h} onChange={h => setDraft({ ...draft, h })} />
      <Wheel label={tr('Minute')} items={range(0, 59).map(pad)} index={draft.mi} onChange={mi => setDraft({ ...draft, mi })} />
    </PickerSheet>
  </>;
}

const useS = makeStyles(t => ({
  field: { gap: 8 },
  label: { color: t.color.text, fontSize: 15, fontWeight: '600' },
  input: { minHeight: 50, borderWidth: 1, borderColor: t.color.border, borderRadius: t.radius.sm, backgroundColor: t.color.surface, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  value: { flex: 1, color: t.color.text, fontSize: 16 },
  placeholder: { color: t.color.muted },
  dim: { opacity: 0.65 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(7,17,31,0.45)' },
  dismiss: { flex: 1 },
  sheet: { width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: t.color.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, gap: 14 },
  title: { color: t.color.text, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  wheels: { flexDirection: 'row', gap: 8 },
  wheel: { flex: 1, height: ITEM * VISIBLE, overflow: 'hidden' },
  band: { position: 'absolute', top: ITEM * 2, width: '100%', height: ITEM, borderRadius: 12, backgroundColor: t.color.elevated },
  wheelContent: { paddingVertical: ITEM * 2 },
  item: { height: ITEM, alignItems: 'center', justifyContent: 'center' },
  itemText: { color: t.color.muted, fontSize: 17 },
  itemActive: { color: t.color.text, fontWeight: '700', fontSize: 19 },
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
}));
