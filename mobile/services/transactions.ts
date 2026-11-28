import { api } from './api';
import { CACHE_KEYS, invalidateCache } from './queryCache';
import {
  QuickInputPreview,
  Transaction,
  TransactionHistoryEntry,
  TransactionPage,
  TransactionPageQuery,
  TransactionType,
  TransactionUpdatePayload,
} from '../types';

export const transactionApi = {
  async getTransactions(params?: {
    start_date?: string;
    end_date?: string;
    type?: TransactionType;
    limit?: number;
    offset?: number;
  }): Promise<Transaction[]> {
    const res = await api.get<Transaction[]>('/api/transactions', { params });
    return res.data;
  },

  /** One filtered page of 20; the backend owns the page size. */
  async getTransactionPage(params: TransactionPageQuery): Promise<TransactionPage> {
    const res = await api.get<TransactionPage>('/api/transactions/page', { params });
    return res.data;
  },

  async getTransaction(id: number): Promise<Transaction> {
    const res = await api.get<Transaction>(`/api/transactions/${id}`);
    return res.data;
  },

  async getTransactionHistory(params?: {
    transaction_id?: number;
    limit?: number;
    offset?: number;
  }): Promise<TransactionHistoryEntry[]> {
    const res = await api.get<TransactionHistoryEntry[]>('/api/transactions/history', { params });
    return res.data;
  },

  async createTransaction(payload: {
    type: TransactionType;
    amount: number;
    category_name?: string;
    category_id?: number;
    note?: string;
    asset_name?: string;
    transaction_date: string;
  }): Promise<Transaction> {
    const res = await api.post<Transaction>('/api/transactions', payload);
    invalidateCache([
      CACHE_KEYS.dashboardPrefix,
      CACHE_KEYS.reportsPrefix,
      CACHE_KEYS.cashFlowPrefix,
      CACHE_KEYS.budgetsPrefix,
      CACHE_KEYS.transactionsPrefix,
    ]);
    return res.data;
  },

  async updateTransaction(
    id: number,
    payload: TransactionUpdatePayload
  ): Promise<Transaction> {
    const res = await api.put<Transaction>(`/api/transactions/${id}`, payload);
    invalidateCache([
      CACHE_KEYS.dashboardPrefix,
      CACHE_KEYS.reportsPrefix,
      CACHE_KEYS.cashFlowPrefix,
      CACHE_KEYS.budgetsPrefix,
      CACHE_KEYS.transactionsPrefix,
      `${CACHE_KEYS.transactionDetailPrefix}${id}`,
    ]);
    return res.data;
  },

  async deleteTransaction(id: number): Promise<void> {
    await api.delete(`/api/transactions/${id}`);
    invalidateCache([
      CACHE_KEYS.dashboardPrefix,
      CACHE_KEYS.reportsPrefix,
      CACHE_KEYS.cashFlowPrefix,
      CACHE_KEYS.budgetsPrefix,
      CACHE_KEYS.transactionsPrefix,
      `${CACHE_KEYS.transactionDetailPrefix}${id}`,
    ]);
  },

  async previewQuickInput(text: string, referenceDate?: string): Promise<QuickInputPreview> {
    const res = await api.post<QuickInputPreview>('/api/transactions/quick-input', {
      text,
      reference_date: referenceDate,
    });
    return res.data;
  },

  async confirmQuickInput(text: string, referenceDate?: string): Promise<Transaction> {
    const res = await api.post<Transaction>('/api/transactions/quick-input/confirm', {
      text,
      reference_date: referenceDate,
    });
    invalidateCache([
      CACHE_KEYS.dashboardPrefix,
      CACHE_KEYS.reportsPrefix,
      CACHE_KEYS.cashFlowPrefix,
      CACHE_KEYS.budgetsPrefix,
      CACHE_KEYS.transactionsPrefix,
    ]);
    return res.data;
  },
};
