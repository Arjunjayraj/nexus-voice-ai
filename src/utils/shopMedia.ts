import type { BusinessType } from '../../shared/types.ts';

export const BUSINESS_CATEGORY_IMAGES: Record<BusinessType, string> = {
  'Hotel & Restaurant': '/src/assets/images/shop_banner_hotel_1797428378649.jpg',
  'Kirana & Grocery': '/src/assets/images/shop_banner_kirana_1797428377493.jpg',
  'Bakery & Cafe': '/src/assets/images/shop_banner_bakery_1797432018196.jpg',
  'Medical & Pharmacy': '/src/assets/images/shop_banner_pharmacy_1797432018637.jpg',
  'Hardware & Electronics': '/src/assets/images/shop_banner_hardware_1797432018818.jpg',
  'General Retail': '/src/assets/images/shop_banner_retail_1797432017973.jpg',
};

export const DEFAULT_OWNER_AVATAR = '/src/assets/images/owner_avatar_portrait_1797428380016.jpg';

export function getShopCategoryImage(businessType: BusinessType): string {
  return BUSINESS_CATEGORY_IMAGES[businessType] || BUSINESS_CATEGORY_IMAGES['General Retail'];
}

export function resolveOwnerAvatar(
  customAvatar: string | undefined,
  authPhotoUrl: string | undefined,
): string | null {
  if (customAvatar === 'none') return null;
  if (customAvatar && customAvatar.trim()) return customAvatar;
  return authPhotoUrl || DEFAULT_OWNER_AVATAR;
}
