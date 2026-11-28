import { AppAlert as Alert } from '../services/appAlert';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Space } from '../utils/theme';
import { createThemedStyles, useTheme } from '../services/theme';
import { RecurringTransaction } from '../types';
import { recurringApi } from '../services/recurring';
import { describeApiError } from '../services/auth';
import { recurringTitle } from '../utils/recurring';
import { Screen } from '../components/ui/Screen';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/Skeleton';
import { FadeIn } from '../components/ui/FadeIn';
import { RecurringFormModal } from '../components/recurring/RecurringFormModal';
import { RecurringRow } from '../components/recurring/RecurringRow';

export default function RecurringScreen() {
  const [items, setItems] = useState<RecurringTransaction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [selected, setSelected] = useState<RecurringTransaction | null>(null);
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const loadData = useCallback(async () => {
    try {
      setItems(await recurringApi.getRecurring());
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'Gagal memuat jadwal transaksi.'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const openCreate = () => {
    setSelected(null);
    setFormVisible(true);
  };

  const openEdit = (item: RecurringTransaction) => {
    setSelected(item);
    setFormVisible(true);
  };

  const toggleActive = async (item: RecurringTransaction) => {
    setBusyId(item.id);
    try {
      await recurringApi.updateRecurring(item.id, { is_active: !item.is_active });
      await loadData();
    } catch (err) {
      Alert.alert('Error', describeApiError(err, 'Gagal mengubah status jadwal.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen
      bottomInset
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={
        <View style={styles.footer}>
          <Button
            title="Tambah jadwal"
            icon="add"
            size="lg"
            onPress={openCreate}
          />
        </View>
      }
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </Pressable>
        <Text style={styles.title}>Transaksi berulang</Text>
      </View>

      <FadeIn>
        <Text style={styles.intro}>
          Catat pemasukan atau pengeluaran yang berulang secara otomatis. Transaksi yang
          terlewat akan disusulkan saat jadwal berjalan lagi.
        </Text>
      </FadeIn>

      {error ? <ErrorState message={error} onRetry={loadData} /> : null}

      {items === null ? (
        <View style={styles.loadingBlock}>
          <SkeletonRows count={4} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="repeat-outline"
          title="Belum ada jadwal"
          message="Buat jadwal mingguan atau bulanan untuk gaji, sewa, langganan, atau cicilan tetap."
          actionLabel="Buat jadwal"
          onAction={openCreate}
        />
      ) : (
        <View>
          {items.map((item) => (
            <RecurringRow
              key={item.id}
              item={item}
              busy={busyId === item.id}
              onPress={() => openEdit(item)}
              onToggle={() => toggleActive(item)}
            />
          ))}
        </View>
      )}

      <RecurringFormModal
        visible={formVisible}
        schedule={selected}
        onClose={() => setFormVisible(false)}
        onSaved={async () => {
          setFormVisible(false);
          setSelected(null);
          await loadData();
        }}
      />
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginBottom: Space.md,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginLeft: -Space.sm,
  },
  title: {
    ...type.h2,
  },
  intro: {
    ...type.caption,
    marginBottom: Space.lg,
    maxWidth: 360,
  },
  loadingBlock: {
    paddingTop: Space.lg,
  },
  footer: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.md,
    paddingBottom: Space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
}));