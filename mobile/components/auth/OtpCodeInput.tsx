import React, { ComponentRef, useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  TextInputKeyPressEvent,
  View,
} from 'react-native';
import { Fonts, Radius, Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';

const OTP_LENGTH = 6;
const SLOTS = [0, 1, 2, 3, 4, 5] as const;

interface OtpCodeInputProps {
  value: string;
  onChange: (nextCode: string) => void;
  disabled?: boolean;
  hasError?: boolean;
}

/**
 * Six-box numeric OTP input supporting sequential typing, paste, and backspace.
 */
export function OtpCodeInput({
  value,
  onChange,
  disabled = false,
  hasError = false,
}: OtpCodeInputProps) {
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const inputRefs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const digits = value.replace(/\D/g, '').slice(0, OTP_LENGTH);

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus?.();
  };

  const handleSlotChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, OTP_LENGTH);
      onChange(pasted);
      focusSlot(Math.min(pasted.length, OTP_LENGTH - 1));
      return;
    }

    const chars = Array.from({ length: OTP_LENGTH }, (_, slot) => digits[slot] ?? '');
    chars[index] = cleaned;
    const nextValue = chars.join('').slice(0, OTP_LENGTH);
    onChange(nextValue);

    if (cleaned && index < OTP_LENGTH - 1) {
      focusSlot(index + 1);
    }
  };

  const handleKeyPress = (index: number, event: TextInputKeyPressEvent) => {
    if (event.nativeEvent.key !== 'Backspace') return;
    if (digits[index]) return;
    if (index <= 0) return;

    const chars = Array.from({ length: OTP_LENGTH }, (_, slot) => digits[slot] ?? '');
    chars[index - 1] = '';
    onChange(chars.join(''));
    focusSlot(index - 1);
  };

  return (
    <View style={styles.row} accessibilityLabel="Masukkan 6 digit kode OTP">
      {SLOTS.map((index) => {
        const digit = digits[index] ?? '';
        const isFocused = focusedIndex === index;
        const borderColor = hasError
          ? colors.danger
          : isFocused || Boolean(digit)
            ? colors.ink
            : colors.lineStrong;

        return (
          <TextInput
            key={index}
            ref={(node) => {
              inputRefs.current[index] = node;
            }}
            value={digit}
            onChangeText={(text) => handleSlotChange(index, text)}
            onKeyPress={(event) => handleKeyPress(index, event)}
            onFocus={() => setFocusedIndex(index)}
            onBlur={() => setFocusedIndex((current) => (current === index ? null : current))}
            editable={!disabled}
            selectTextOnFocus
            keyboardType="number-pad"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            textContentType={index === 0 ? 'oneTimeCode' : 'none'}
            maxLength={index === 0 ? OTP_LENGTH : 2}
            placeholder="-"
            placeholderTextColor={colors.inkMuted}
            selectionColor={colors.ink}
            accessibilityLabel={`Digit OTP ${index + 1}`}
            style={[
              styles.box,
              {
                borderColor,
                backgroundColor: digit ? colors.surfaceAlt : colors.surface,
              },
              isFocused && styles.boxFocused,
            ]}
          />
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles(({ colors }) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: Space.xs,
      marginBottom: Space.md,
    },
    box: {
      flex: 1,
      minWidth: 42,
      maxWidth: 52,
      height: 54,
      borderWidth: 1.5,
      borderRadius: Radius.control,
      textAlign: 'center',
      fontFamily: Fonts.semibold,
      fontSize: 22,
      color: colors.ink,
      fontVariant: ['tabular-nums'],
    },
    boxFocused: {
      borderWidth: 2,
    },
  })
);
