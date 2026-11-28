import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../services/theme';
import { AppLockState } from '../../services/appLock';
import { isValidLockPattern } from '../../utils/lockPattern';
import { PatternInput } from './PatternInput';
import { ActionRow, LockButton, PinField } from './AppLockComponents';

type AppLockStyles = Record<string, any>;

export function AppLockOverviewView({
  lockState,
  errorNotice,
  reducedMotion,
  fieldsDisabled,
  checkingBiometrics,
  biometricUsable,
  biometricHint,
  openView,
  styles,
  colors,
}: {
  lockState: AppLockState;
  errorNotice: React.ReactNode;
  reducedMotion: boolean;
  fieldsDisabled: boolean;
  checkingBiometrics: boolean;
  biometricUsable: boolean;
  biometricHint: string;
  openView: (view: 'enable' | 'change-pin' | 'biometrics' | 'pattern' | 'pattern-display' | 'remove-pattern' | 'disable') => void;
  styles: AppLockStyles;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <>
      <View style={styles.summary}>
        <View style={styles.summaryHeader}>
          <View
            style={[styles.statusIcon, lockState.enabled && styles.enabledIcon]}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
          >
            <Ionicons
              name={lockState.enabled ? 'shield-checkmark-outline' : 'lock-open-outline'}
              size={22}
              color={lockState.enabled ? colors.income : colors.inkSoft}
            />
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.summaryTitle}>{lockState.enabled ? 'Aktif' : 'Nonaktif'}</Text>
            <Text style={styles.summaryText}>
              {lockState.enabled
                ? 'Your PIN protects access on this device.'
                : 'Set a six-digit PIN to protect access on this device.'}
            </Text>
          </View>
        </View>
        {lockState.enabled ? (
          <Text style={styles.fallbackNote}>PIN is always available as your fallback.</Text>
        ) : null}
      </View>
      {errorNotice}
      {!lockState.enabled ? (
        <View style={styles.focusContent}>
          <Text style={styles.body}>
            Buat PIN 6 digit angka. Jika kamu lupa PIN di kemudian hari, kamu perlu keluar dan
            masuk kembali ke akunmu.
          </Text>
          <LockButton
            reducedMotion={reducedMotion}
            title="Aktifkan PIN 6 digit"
            onPress={() => openView('enable')}
            disabled={fieldsDisabled}
          />
        </View>
      ) : (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Unlock methods
            </Text>
            <ActionRow
              reducedMotion={reducedMotion}
              icon="key-outline"
              title="Ganti PIN"
              hint="6-digit PIN. Active and required as your fallback."
              onPress={() => openView('change-pin')}
              disabled={fieldsDisabled}
            />
            <ActionRow
              reducedMotion={reducedMotion}
              icon="grid-outline"
              title={lockState.patternEnabled ? 'Ubah pola kunci' : 'Atur pola kunci'}
              hint={
                lockState.patternEnabled
                  ? 'Active. Optional drag pattern alongside your PIN.'
                  : 'Off. Add an optional 4-9 dot drag pattern.'
              }
              onPress={() => openView('pattern')}
              disabled={fieldsDisabled}
            />
            {lockState.patternEnabled ? (
              <ActionRow
                reducedMotion={reducedMotion}
                icon={lockState.patternLinesVisible !== false ? 'eye-outline' : 'eye-off-outline'}
                title="Pattern line visibility"
                hint={lockState.patternLinesVisible !== false ? 'Visible on unlock' : 'Hidden on unlock'}
                onPress={() => openView('pattern-display')}
                disabled={fieldsDisabled}
              />
            ) : null}
            <ActionRow
              reducedMotion={reducedMotion}
              icon="finger-print-outline"
              title="Sidik jari / biometrik"
              hint={biometricHint}
              onPress={() => openView('biometrics')}
              disabled={fieldsDisabled || checkingBiometrics || !biometricUsable}
              busy={checkingBiometrics}
              last
            />
          </View>
          <View style={styles.dangerArea}>
            <Text style={styles.sectionLabel} accessibilityRole="header">
              Remove protection
            </Text>
            {lockState.patternEnabled ? (
              <ActionRow
                reducedMotion={reducedMotion}
                icon="trash-outline"
                title="Hapus pola kunci"
                hint="Remove only the pattern. Your PIN stays active."
                onPress={() => openView('remove-pattern')}
                disabled={fieldsDisabled}
                danger
              />
            ) : null}
            <ActionRow
              reducedMotion={reducedMotion}
              icon="lock-open-outline"
              title="Nonaktifkan kunci aplikasi"
              hint="Remove PIN, pattern, and biometrics from this device."
              onPress={() => openView('disable')}
              disabled={fieldsDisabled}
              danger
              last
            />
          </View>
        </>
      )}
    </>
  );
}

export function AppLockPinFormView({
  mode,
  currentPin,
  newPin,
  confirmPin,
  fieldsDisabled,
  isBusy,
  inCooldown,
  reducedMotion,
  errorNotice,
  updatePin,
  onSubmit,
  styles,
}: {
  mode: 'enable' | 'change-pin';
  currentPin: string;
  newPin: string;
  confirmPin: string;
  fieldsDisabled: boolean;
  isBusy: boolean;
  inCooldown: boolean;
  reducedMotion: boolean;
  errorNotice: React.ReactNode;
  updatePin: (text: string, field: 'current' | 'new' | 'confirm') => void;
  onSubmit: () => void;
  styles: AppLockStyles;
}) {
  return (
    <>
      <Text style={styles.body}>
        {mode === 'enable'
          ? 'Create and confirm a six-digit PIN for this device.'
          : 'Verify your current PIN, then choose and confirm a new six-digit PIN.'}
      </Text>
      {mode === 'change-pin' ? (
        <PinField
          label="PIN saat ini"
          value={currentPin}
          onChange={(text) => updatePin(text, 'current')}
          disabled={fieldsDisabled}
        />
      ) : null}
      <PinField
        label="PIN baru (6 digit)"
        accessibilityLabel="PIN baru 6 digit"
        value={newPin}
        onChange={(text) => updatePin(text, 'new')}
        disabled={fieldsDisabled}
      />
      <PinField
        label="Konfirmasi PIN baru"
        value={confirmPin}
        onChange={(text) => updatePin(text, 'confirm')}
        onSubmit={onSubmit}
        disabled={fieldsDisabled}
      />
      {errorNotice}
      <LockButton
        reducedMotion={reducedMotion}
        title={mode === 'enable' ? 'Aktifkan kunci aplikasi' : 'Simpan PIN baru'}
        onPress={onSubmit}
        busy={isBusy}
        disabled={inCooldown}
      />
    </>
  );
}

export function AppLockPatternDisplayView({
  patternLinesDraft,
  currentPin,
  fieldsDisabled,
  isBusy,
  inCooldown,
  reducedMotion,
  errorNotice,
  onSelectLines,
  updatePin,
  onSave,
  styles,
  colors,
}: {
  patternLinesDraft: boolean | null;
  currentPin: string;
  fieldsDisabled: boolean;
  isBusy: boolean;
  inCooldown: boolean;
  reducedMotion: boolean;
  errorNotice: React.ReactNode;
  onSelectLines: (visible: boolean) => void;
  updatePin: (text: string, field: 'current' | 'new' | 'confirm') => void;
  onSave: () => void;
  styles: AppLockStyles;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <>
      <Text style={styles.body}>
        Hide lines also hides selected-dot feedback on the unlock screen. Every dot keeps its
        neutral appearance while drawing. Setup and repeat always show lines and selected-dot
        feedback.
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Pattern drawing feedback">
        {([
          { visible: true, label: 'Show lines' },
          { visible: false, label: 'Hide lines' },
        ] as const).map(({ visible, label }) => {
          const selected = patternLinesDraft === visible;
          return (
            <Pressable
              key={label}
              onPress={() => onSelectLines(visible)}
              disabled={fieldsDisabled}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: selected, selected, disabled: fieldsDisabled }}
              style={({ pressed }) => [
                styles.actionRow,
                !visible && styles.lastRow,
                pressed && styles.pressed,
                pressed && !reducedMotion && styles.pressedScale,
              ]}
            >
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, fieldsDisabled && styles.disabledText]}>
                  {label}
                </Text>
              </View>
              <View
                style={styles.rowAccessory}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              >
                <Ionicons
                  name={selected ? 'radio-button-on-outline' : 'radio-button-off-outline'}
                  size={20}
                  color={colors.inkSoft}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
      <PinField
        label="PIN saat ini"
        value={currentPin}
        onChange={(text) => updatePin(text, 'current')}
        onSubmit={onSave}
        disabled={fieldsDisabled}
      />
      {errorNotice}
      <LockButton
        reducedMotion={reducedMotion}
        title="Save"
        onPress={onSave}
        busy={isBusy}
        disabled={inCooldown || patternLinesDraft === null}
      />
    </>
  );
}

export function AppLockPatternSetupView({
  patternEnabled,
  patternStep,
  newPattern,
  confirmPattern,
  currentPin,
  fieldsDisabled,
  isBusy,
  inCooldown,
  reducedMotion,
  errorNotice,
  onDrawingChange,
  onChangeNewPattern,
  onChangeConfirmPattern,
  onAdvanceToRepeat,
  onBackToDraw,
  updatePin,
  onSavePattern,
  styles,
}: {
  patternEnabled: boolean;
  patternStep: 'summary' | 'draw' | 'repeat';
  newPattern: number[];
  confirmPattern: number[];
  currentPin: string;
  fieldsDisabled: boolean;
  isBusy: boolean;
  inCooldown: boolean;
  reducedMotion: boolean;
  errorNotice: React.ReactNode;
  onDrawingChange: (drawing: boolean) => void;
  onChangeNewPattern: (next: number[]) => void;
  onChangeConfirmPattern: (next: number[]) => void;
  onAdvanceToRepeat: () => void;
  onBackToDraw: () => void;
  updatePin: (text: string, field: 'current' | 'new' | 'confirm') => void;
  onSavePattern: () => void;
  styles: AppLockStyles;
}) {
  return (
    <>
      <Text style={styles.body}>
        Add a drag pattern alongside your PIN. Your six-digit PIN remains available.
      </Text>
      <Text style={styles.stepIndicator}>
        {patternStep === 'repeat' ? 'Langkah 2 dari 2' : 'Langkah 1 dari 2'}
      </Text>
      {patternStep !== 'repeat' ? (
        <>
          <PatternInput
            label={
              patternEnabled
                ? 'Gambar pola baru (4-9 titik)'
                : 'Buat pola baru (4-9 titik)'
            }
            hint="Sentuh salah satu titik lalu tarik garis tanpa melepas jari."
            value={newPattern}
            onDrawingChange={onDrawingChange}
            onChange={onChangeNewPattern}
            disabled={fieldsDisabled}
            accessibilityLabel="Pola baru 3x3"
          />
          {errorNotice}
          <LockButton
            reducedMotion={reducedMotion}
            title="Lanjut ke konfirmasi pola"
            onPress={onAdvanceToRepeat}
            disabled={fieldsDisabled || !isValidLockPattern(newPattern)}
          />
        </>
      ) : (
        <>
          <View style={styles.methodNote}>
            <Text style={styles.body}>
              Pola pertama siap dikonfirmasi. Ulangi pola yang sama lalu masukkan PIN saat ini di
              bawah untuk menyimpan.
            </Text>
          </View>
          <PatternInput
            label="Ulangi pola baru untuk konfirmasi"
            hint="Tarik pola yang sama persis seperti langkah sebelumnya."
            value={confirmPattern}
            onDrawingChange={onDrawingChange}
            onChange={onChangeConfirmPattern}
            disabled={fieldsDisabled}
            accessibilityLabel="Konfirmasi pola baru 3x3"
          />
          <PinField
            label="PIN saat ini untuk menyimpan pola"
            value={currentPin}
            onChange={(text) => updatePin(text, 'current')}
            onSubmit={onSavePattern}
            disabled={fieldsDisabled}
          />
          {errorNotice}
          <LockButton
            reducedMotion={reducedMotion}
            title={patternEnabled ? 'Simpan pola baru' : 'Aktifkan pola kunci'}
            onPress={onSavePattern}
            busy={isBusy}
            disabled={inCooldown || !isValidLockPattern(confirmPattern)}
          />
          <LockButton
            reducedMotion={reducedMotion}
            title="Gambar ulang pola pertama"
            secondary
            onPress={onBackToDraw}
            disabled={fieldsDisabled}
          />
        </>
      )}
    </>
  );
}
