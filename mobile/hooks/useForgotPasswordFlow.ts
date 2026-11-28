import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AxiosError } from 'axios';
import { authApi, describeApiError } from '../services/auth';
import { utf8ByteLength } from '../utils/password';

export type ForgotPasswordStep = 'email' | 'otp' | 'reset';

const RESEND_COOLDOWN_SECONDS = 60;

function validateIndonesianPassword(password: string): string | null {
  if (password.length < 8) {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (utf8ByteLength(password) > 72) {
    return 'Kata sandi maksimal 72 byte UTF-8.';
  }
  return null;
}

/**
 * State machine for 3-step password recovery: email -> 6-digit OTP verification -> new password.
 */
export function useForgotPasswordFlow() {
  const [step, setStep] = useState<ForgotPasswordStep>('email');
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const verifySeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (step !== 'otp' || resendSeconds <= 0) return;
    const timer = setTimeout(() => {
      if (mountedRef.current) {
        setResendSeconds((prev) => Math.max(0, prev - 1));
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [step, resendSeconds]);

  const clearSecrets = useCallback(() => {
    verifySeqRef.current += 1;
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        clearSecrets();
      };
    }, [clearSecrets])
  );

  const handleBackToLogin = useCallback(() => {
    clearSecrets();
    router.replace('/(auth)/login');
  }, [clearSecrets]);

  const handleChangeEmail = useCallback(() => {
    if (loading || verifyingOtp || resending) return;
    clearSecrets();
    setRequestId(null);
    setResendSeconds(0);
    setError(null);
    setStep('email');
  }, [clearSecrets, loading, resending, verifyingOtp]);

  const handleRequestCode = useCallback(async () => {
    if (loading || verifyingOtp || resending) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Masukkan alamat email akun Anda.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Format email tidak valid.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await authApi.forgotPassword({ email: trimmedEmail });
      if (!mountedRef.current) return;
      setRequestId(res.request_id);
      setVerifiedEmail(trimmedEmail.toLowerCase());
      clearSecrets();
      setResendSeconds(RESEND_COOLDOWN_SECONDS);
      setStep('otp');
    } catch (err) {
      if (!mountedRef.current) return;
      const status = (err as AxiosError).response?.status;
      if (status === 404) {
        setError(describeApiError(err, 'Email tidak terdaftar.'));
      } else if (status === 409) {
        setError(
          describeApiError(
            err,
            'Akun ini masuk menggunakan Google. Silakan masuk dengan Google.'
          )
        );
      } else if (status === 503) {
        setError(
          describeApiError(
            err,
            'Layanan email pemulihan sedang tidak tersedia. Coba lagi nanti.'
          )
        );
      } else {
        setError(describeApiError(err, 'Gagal mengirim kode OTP. Silakan coba lagi.'));
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [clearSecrets, email, loading, resending, verifyingOtp]);

  const verifyOtpCode = useCallback(
    async (digits: string, activeRequestId: string) => {
      const seq = verifySeqRef.current + 1;
      verifySeqRef.current = seq;
      setVerifyingOtp(true);
      setError(null);
      try {
        await authApi.verifyResetCode({
          request_id: activeRequestId,
          code: digits,
        });
        if (!mountedRef.current || verifySeqRef.current !== seq) return;
        setStep('reset');
      } catch (err) {
        if (!mountedRef.current || verifySeqRef.current !== seq) return;
        setCode('');
        setError(
          describeApiError(
            err,
            'Kode OTP salah atau sudah kedaluwarsa. Periksa kembali kode di email Anda.'
          )
        );
      } finally {
        if (mountedRef.current && verifySeqRef.current === seq) {
          setVerifyingOtp(false);
        }
      }
    },
    []
  );

  const handleOtpChange = useCallback(
    (nextRaw: string) => {
      if (verifyingOtp || resending || loading) return;
      const digits = nextRaw.replace(/\D/g, '').slice(0, 6);
      setCode(digits);
      if (error) setError(null);
      if (digits.length === 6 && requestId && step === 'otp') {
        void verifyOtpCode(digits, requestId);
      }
    },
    [error, loading, requestId, resending, step, verifyOtpCode, verifyingOtp]
  );

  const handleResendCode = useCallback(async () => {
    if (loading || verifyingOtp || resending || resendSeconds > 0) return;
    const targetEmail = verifiedEmail || email.trim();
    if (!targetEmail) {
      setStep('email');
      return;
    }

    setResending(true);
    setError(null);
    try {
      const res = await authApi.forgotPassword({ email: targetEmail });
      if (!mountedRef.current) return;
      verifySeqRef.current += 1;
      setRequestId(res.request_id);
      setCode('');
      setResendSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(describeApiError(err, 'Gagal mengirim ulang kode OTP. Coba lagi nanti.'));
    } finally {
      if (mountedRef.current) setResending(false);
    }
  }, [email, loading, resendSeconds, resending, verifiedEmail, verifyingOtp]);

  const handleResetPassword = useCallback(async () => {
    if (loading || verifyingOtp || resending) return;
    if (!requestId || code.length !== 6) {
      setError('Sesi verifikasi tidak valid. Silakan minta kode OTP baru.');
      setStep('email');
      return;
    }

    const passwordError = validateIndonesianPassword(newPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Kata sandi baru dan konfirmasi kata sandi tidak cocok.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await authApi.resetPassword({
        request_id: requestId,
        code,
        new_password: newPassword,
      });
      if (!mountedRef.current) return;
      clearSecrets();
      setRequestId(null);
      Alert.alert(
        'Kata sandi diperbarui',
        res.message || 'Kata sandi Anda berhasil diubah. Silakan masuk dengan kata sandi baru.'
      );
      router.replace('/(auth)/login');
    } catch (err) {
      if (!mountedRef.current) return;
      const errCode = (err as AxiosError<{ error_code?: string }>).response?.data?.error_code;
      if (errCode === 'invalid_reset_code' || errCode === 'expired_reset_code') {
        setCode('');
        setStep('otp');
      }
      setError(
        describeApiError(
          err,
          'Kode OTP tidak valid atau sudah kedaluwarsa. Silakan minta kode baru.'
        )
      );
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [
    clearSecrets,
    code,
    confirmPassword,
    loading,
    newPassword,
    requestId,
    resending,
    verifyingOtp,
  ]);

  const confirmMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  return {
    step,
    email,
    setEmail: (next: string) => {
      setEmail(next);
      if (error) setError(null);
    },
    verifiedEmail: verifiedEmail || email.trim(),
    code,
    newPassword,
    setNewPassword: (next: string) => {
      setNewPassword(next);
      if (error) setError(null);
    },
    confirmPassword,
    setConfirmPassword: (next: string) => {
      setConfirmPassword(next);
      if (error) setError(null);
    },
    showNewPassword,
    toggleShowNewPassword: () => setShowNewPassword((prev) => !prev),
    showConfirmPassword,
    toggleShowConfirmPassword: () => setShowConfirmPassword((prev) => !prev),
    loading,
    verifyingOtp,
    resending,
    resendSeconds,
    error,
    confirmMismatch,
    handleBackToLogin,
    handleChangeEmail,
    handleRequestCode,
    handleOtpChange,
    handleResendCode,
    handleResetPassword,
  };
}
