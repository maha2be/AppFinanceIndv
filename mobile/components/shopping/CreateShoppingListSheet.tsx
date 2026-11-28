import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Space } from '../../utils/theme';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Sheet } from '../ui/Sheet';

interface CreateShoppingListSheetProps {
  visible: boolean;
  title: string;
  budgetInput: string;
  notesInput: string;
  formError: string | null;
  saving: boolean;
  onChangeTitle: (value: string) => void;
  onChangeBudget: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onCreate: () => void;
  onClose: () => void;
}

export function CreateShoppingListSheet({
  visible,
  title,
  budgetInput,
  notesInput,
  formError,
  saving,
  onChangeTitle,
  onChangeBudget,
  onChangeNotes,
  onCreate,
  onClose,
}: CreateShoppingListSheetProps) {
  const theme = useTheme();
  const styles = useStyles(theme);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Daftar belanja baru"
      footer={
        <>
          <Button title="Buat daftar" loading={saving} onPress={onCreate} size="lg" />
          <Button title="Batal" variant="ghost" onPress={onClose} disabled={saving} />
        </>
      }
    >
      <ScrollView
        style={styles.sheetScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {formError ? (
          <Text style={styles.formError} accessibilityLiveRegion="polite">
            {formError}
          </Text>
        ) : null}

        <Input
          label="Judul"
          placeholder="List Belanja Bulanan"
          value={title}
          onChangeText={onChangeTitle}
          maxLength={100}
          editable={!saving}
          accessibilityLabel="Judul daftar belanja"
        />
        <Input
          label="Target budget (opsional)"
          placeholder="500000"
          value={budgetInput}
          onChangeText={onChangeBudget}
          keyboardType="numeric"
          leading="Rp"
          editable={!saving}
          hint="Kosongkan jika tidak memakai batas budget."
          accessibilityLabel="Target budget"
        />
        <Input
          label="Catatan stok / pengingat (opsional)"
          placeholder="Misalnya: Masih ada deodorant & tisu. Budget di luar beras."
          value={notesInput}
          onChangeText={onChangeNotes}
          multiline
          maxLength={1000}
          editable={!saving}
          accessibilityLabel="Catatan daftar belanja"
        />
      </ScrollView>
    </Sheet>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    sheetScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    formError: {
      ...type.caption,
      color: colors.danger,
      marginBottom: Space.md,
    },
  })
);
