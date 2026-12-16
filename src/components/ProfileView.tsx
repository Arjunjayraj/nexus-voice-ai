import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, LogOut, Save, Store, Trash2, Upload, User } from 'lucide-react';
import type { AuthUser, BusinessType, LanguageMode, ShopProfile } from '../../shared/types.ts';
import { getShopCategoryImage, resolveOwnerAvatar } from '../utils/shopMedia.ts';

interface ProfileViewProps {
  profile: ShopProfile;
  authUser: AuthUser;
  onUpdateProfile: (updates: Partial<ShopProfile>) => Promise<void>;
  onLogout: () => void;
}

const BUSINESS_TYPES: BusinessType[] = [
  'Hotel & Restaurant',
  'Kirana & Grocery',
  'Bakery & Cafe',
  'Medical & Pharmacy',
  'Hardware & Electronics',
  'General Retail',
];

const LANGUAGE_MODES: Array<{ id: LanguageMode; label: string }> = [
  { id: 'auto', label: 'Multilingual Auto-Detect' },
  { id: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { id: 'hi', label: 'Hindi (हिन्दी)' },
  { id: 'hinglish', label: 'Hinglish' },
];

async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 8 MB.');
  }

  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = imageUrl;
    });

    const targetSize = 160;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }

    const srcMin = Math.min(img.width, img.height);
    const sx = Math.max(0, (img.width - srcMin) / 2);
    const sy = Math.max(0, (img.height - srcMin) / 2);

    ctx.fillStyle = '#FAF8F5';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, targetSize, targetSize);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 65000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.62);
    }
    if (dataUrl.length > 78000) {
      throw new Error('Compressed image is still too large. Please pick a simpler image.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function ProfileView({
  profile,
  authUser,
  onUpdateProfile,
  onLogout,
}: ProfileViewProps) {
  const [shopName, setShopName] = useState(profile.shopName);
  const [businessType, setBusinessType] = useState<BusinessType>(profile.businessType);
  const [ownerName, setOwnerName] = useState(profile.ownerName);
  const [phone, setPhone] = useState(profile.phone);
  const [location, setLocation] = useState(profile.location);
  const [gstin, setGstin] = useState(profile.gstin ?? '');
  const [upiId, setUpiId] = useState(profile.upiId ?? '');
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageMode>(profile.defaultLanguage);
  const [lowStockAlertsEnabled, setLowStockAlertsEnabled] = useState(profile.lowStockAlertsEnabled);

  const [savingProfile, setSavingProfile] = useState(false);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [thumbFailed, setThumbFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setShopName(profile.shopName);
    setBusinessType(profile.businessType);
    setOwnerName(profile.ownerName);
    setPhone(profile.phone);
    setLocation(profile.location);
    setGstin(profile.gstin ?? '');
    setUpiId(profile.upiId ?? '');
    setDefaultLanguage(profile.defaultLanguage);
    setLowStockAlertsEnabled(profile.lowStockAlertsEnabled);
    setThumbFailed(false);
    setAvatarFailed(false);
  }, [profile]);

  const thumbUrl = getShopCategoryImage(businessType);
  const avatarUrl = resolveOwnerAvatar(profile.ownerAvatar, authUser.photoURL);

  useEffect(() => {
    setThumbFailed(false);
  }, [businessType]);

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUpdatingAvatar(true);
    setProfileNotice(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      await onUpdateProfile({ ownerAvatar: dataUrl });
      setAvatarFailed(false);
      setProfileNotice({
        ok: true,
        text: 'Profile photo updated.',
      });
    } catch (err) {
      setProfileNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to upload profile photo.',
      });
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUpdatingAvatar(true);
    setProfileNotice(null);
    try {
      await onUpdateProfile({ ownerAvatar: 'none' });
      setAvatarFailed(false);
      setProfileNotice({
        ok: true,
        text: 'Profile photo removed.',
      });
    } catch (err) {
      setProfileNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to remove profile photo.',
      });
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      await onUpdateProfile({
        shopName,
        businessType,
        ownerName,
        phone,
        location,
        gstin,
        upiId,
        defaultLanguage,
        lowStockAlertsEnabled,
      });
      setProfileNotice({
        ok: true,
        text: `Saved profile for "${shopName}". Voice AI now operates as ${shopName}.`,
      });
    } catch (err) {
      setProfileNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save shop profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#241D1A]">
            Shop Profile
          </h1>
          <p className="mt-1 text-sm text-[#665B52]">
            Configure your business identity for Voice AI and Cloud Firestore sync
          </p>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-white px-4 py-2 text-sm font-medium text-[#4C423B] transition-colors hover:border-[#2D4A3E] hover:text-[#2D4A3E]"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      {/* Compact Shop Identity Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E4DDD0] bg-white p-4 sm:p-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-[#E4DDD0] bg-[#F1ECE1]">
            {!thumbFailed ? (
              <img
                src={thumbUrl}
                alt={`${businessType} store interior`}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#2D4A3E]">
                <Store className="h-6 w-6" />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#241D1A] truncate">
              {shopName || profile.shopName}
            </h2>
            <p className="mt-0.5 text-xs text-[#665B52] truncate">
              {businessType} · {location || profile.location}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#E4DDD0] bg-[#F1ECE1]">
              {avatarUrl && !avatarFailed ? (
                <img
                  src={avatarUrl}
                  alt={profile.ownerName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#665B52]">
                  <User className="h-5 w-5" />
                </div>
              )}
            </div>
            <div className="text-left">
              <div className="text-xs font-semibold text-[#241D1A]">{profile.ownerName}</div>
              <div className="text-[11px] text-[#665B52]">{authUser.email}</div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleAvatarFileChange(e)}
            className="hidden"
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={updatingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#2D4A3E] transition-colors hover:border-[#2D4A3E] hover:bg-[#EDF3F0] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {updatingAvatar ? 'Updating...' : 'Upload Photo'}
            </button>

            {avatarUrl && (
              <button
                type="button"
                disabled={updatingAvatar}
                onClick={() => void handleRemoveAvatar()}
                aria-label="Remove profile photo"
                title="Remove profile photo"
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#665B52] transition-colors hover:border-[#E8BBA8] hover:bg-[#FDF2ED] hover:text-[#A74A29] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Shop Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-[#E4DDD0] bg-white p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-[#E4DDD0] pb-4">
          <Store className="h-5 w-5 text-[#2D4A3E]" />
          <div>
            <h2 className="text-base font-semibold text-[#241D1A]">Business &amp; Store Details</h2>
            <p className="text-xs text-[#665B52]">
              Flexible for any hotel, restaurant, kirana, cafe, pharmacy, hardware, or retail shop
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Shop / Business Name
            </label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Sri Sai Darshini Hotel"
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Business Category
            </label>
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as BusinessType)}
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            >
              {BUSINESS_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Owner / Manager Name
            </label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Phone Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98450 11223"
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Shop Address / Area
            </label>
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Store UPI ID (Optional)
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="srisaidarshini@okaxis"
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              GSTIN (Optional)
            </label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              placeholder="29AABCS1429B1Z5"
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm font-mono text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4C423B] mb-1.5">
              Default Voice Language
            </label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as LanguageMode)}
              className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
            >
              {LANGUAGE_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#4C423B]">
              <input
                type="checkbox"
                checked={lowStockAlertsEnabled}
                onChange={(e) => setLowStockAlertsEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-[#D5CBB9] accent-[#2D4A3E]"
              />
              <span>Enable voice low-stock alerts</span>
            </label>
          </div>
        </div>

        {profileNotice && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              profileNotice.ok
                ? 'border-[#C5D5CD] bg-[#EDF3F0] text-[#2D4A3E]'
                : 'border-[#F1C7B6] bg-[#FDF2ED] text-[#A74A29]'
            }`}
          >
            {profileNotice.ok && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2D4A3E]" />}
            <span>{profileNotice.text}</span>
          </div>
        )}

        <div className="flex justify-end border-t border-[#E4DDD0] pt-4">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#D96B43] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#C25A34] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? 'Saving Profile...' : 'Save Shop Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
