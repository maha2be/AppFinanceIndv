import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppAlert as Alert } from '../services/appAlert';
import { User } from '../types';
import { authApi, describeApiError } from '../services/auth';
import { isGoogleAuthAvailable } from '../services/googleAuth';

export function useSettingsProfile() {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [googleAvailable, setGoogleAvailable] = useState<boolean | null>(null);
  const [linkSheetVisible, setLinkSheetVisible] = useState(false);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const mounted = useRef(true);
  const focused = useRef(false);
  const profileRequest = useRef(0);
  const profileReadyRef = useRef(false);
  const telegramBusy = useRef(false);
  const googleSheetOpen = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    isGoogleAuthAvailable()
      .then((ok) => {
        if (active) setGoogleAvailable(ok);
      })
      .catch(() => {
        if (active) setGoogleAvailable(false);
      });
    return () => {
      active = false;
      mounted.current = false;
      profileReadyRef.current = false;
      profileRequest.current += 1;
    };
  }, []);

  const loadProfile = useCallback(async () => {
    if (!mounted.current || !focused.current) return;
    const request = ++profileRequest.current;
    const isCurrent = () =>
      mounted.current && focused.current && request === profileRequest.current;
    profileReadyRef.current = false;
    setProfileLoading(true);
    try {
      const profile = await authApi.getProfile();
      if (!isCurrent()) return;
      if (!profile) throw new Error('Missing account details.');
      setUser(profile);
      setError(null);
      profileReadyRef.current = true;
    } catch (err) {
      if (isCurrent()) setError(describeApiError(err, 'Gagal memuat profil.'));
    } finally {
      if (isCurrent()) setProfileLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void loadProfile();
      return () => {
        focused.current = false;
        profileReadyRef.current = false;
        profileRequest.current += 1;
      };
    }, [loadProfile])
  );

  const profileReady = user !== null && !profileLoading && !error;
  const accountBusy = linking || unlinking || linkSheetVisible;
  const profileActionsDisabled = !profileReady || accountBusy;

  const canUseProfile = useCallback(
    () =>
      mounted.current &&
      focused.current &&
      profileReadyRef.current &&
      !telegramBusy.current &&
      !googleSheetOpen.current,
    []
  );

  const openGoogleLinkSheet = useCallback(() => {
    if (!canUseProfile()) return;
    googleSheetOpen.current = true;
    setLinkSheetVisible(true);
  }, [canUseProfile]);

  const closeGoogleLinkSheet = useCallback(() => {
    googleSheetOpen.current = false;
    if (mounted.current) setLinkSheetVisible(false);
  }, []);

  const handleGoogleLinked = useCallback((linkedUser: User) => {
    if (!mounted.current || !focused.current) return;
    profileRequest.current += 1;
    profileReadyRef.current = true;
    setUser(linkedUser);
    setError(null);
    setProfileLoading(false);
    googleSheetOpen.current = false;
    setLinkSheetVisible(false);
  }, []);

  const handleLinkTelegram = useCallback(async () => {
    if (!canUseProfile()) return;
    telegramBusy.current = true;
    setLinking(true);
    try {
      const { code, expires_in_minutes } = await authApi.createTelegramLinkToken();
      if (!mounted.current || !focused.current) return;
      Alert.alert(
        'Kode tautan Telegram',
        `Kirim perintah berikut ke bot Telegram APundi:\n\n/link ${code}\n\nKode berlaku ${expires_in_minutes} menit dan hanya bisa dipakai sekali.`
      );
    } catch (err) {
      if (mounted.current && focused.current) {
        Alert.alert('Gagal membuat kode', describeApiError(err, 'Coba lagi sebentar lagi.'));
      }
    } finally {
      telegramBusy.current = false;
      if (mounted.current) setLinking(false);
    }
  }, [canUseProfile]);

  const handleUnlinkTelegram = useCallback(() => {
    if (!canUseProfile() || !user?.telegram_linked) return;
    Alert.alert(
      'Putuskan tautan Telegram',
      'Data keuanganmu tetap aman. Setelah diputus, kamu bisa menautkan akun Telegram lain lewat kode baru.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Putuskan',
          style: 'destructive',
          onPress: async () => {
            if (!canUseProfile()) return;
            telegramBusy.current = true;
            setUnlinking(true);
            try {
              await authApi.unlinkTelegram();
              await loadProfile();
            } catch (err) {
              if (mounted.current && focused.current) {
                Alert.alert(
                  'Gagal memutus tautan',
                  describeApiError(err, 'Coba lagi sebentar lagi.')
                );
              }
            } finally {
              telegramBusy.current = false;
              if (mounted.current) setUnlinking(false);
            }
          },
        },
      ]
    );
  }, [canUseProfile, loadProfile, user?.telegram_linked]);

  return {
    mounted,
    focused,
    user,
    error,
    profileLoading,
    googleAvailable,
    linkSheetVisible,
    linking,
    unlinking,
    profileReady,
    accountBusy,
    profileActionsDisabled,
    canUseProfile,
    loadProfile,
    openGoogleLinkSheet,
    closeGoogleLinkSheet,
    handleGoogleLinked,
    handleLinkTelegram,
    handleUnlinkTelegram,
  };
}
