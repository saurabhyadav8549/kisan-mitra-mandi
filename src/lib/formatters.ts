import type { RiceCategory, RequestStatus } from '@/types/database';

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(phone: string): boolean {
  return /^[6-9][0-9]{9}$/.test(phone);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

export function formatDateIN(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getCategoryVisual(category: RiceCategory): {
  sticker: string;
  badgeClass: string;
  iconBgClass: string;
} {
  switch (category) {
    case 'Sugandhit Premium':
      return {
        sticker: '✨🌾',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
        iconBgClass: 'bg-gradient-to-br from-amber-50 to-amber-100 border-amber-200',
      };
    case 'Long Grain':
      return {
        sticker: '🌾⭐',
        badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-200',
        iconBgClass: 'bg-gradient-to-br from-yellow-50 to-amber-100 border-yellow-200',
      };
    case 'Usna / Desi':
      return {
        sticker: '🌿🍚',
        badgeClass: 'bg-lime-100 text-lime-900 border-lime-200',
        iconBgClass: 'bg-gradient-to-br from-lime-50 to-emerald-100 border-lime-200',
      };
    default:
      return {
        sticker: '🌾',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
        iconBgClass: 'bg-gradient-to-br from-emerald-50 to-green-100 border-emerald-200',
      };
  }
}

export function getStatusVisual(status: RequestStatus): {
  labelHi: string;
  badgeClass: string;
} {
  switch (status) {
    case 'pending':
      return {
        labelHi: 'पेंडिंग (इंतजार)',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      };
    case 'accepted':
      return {
        labelHi: 'कन्फर्म (पिकअप तय)',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      };
    case 'picked_up':
      return {
        labelHi: 'पिकअप व पेमेंट पूरा',
        badgeClass: 'bg-green-700 text-white border-green-800',
      };
    case 'cancelled':
      return {
        labelHi: 'रद्द (Cancelled)',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
      };
  }
}
