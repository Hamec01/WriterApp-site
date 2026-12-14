/**
 * assetsService.ts - Asset management for map editor
 * Handles loading, organizing, and managing textures/images for the map
 */

export interface Asset {
  id: string;
  path: string;
  name: string;
  category: string;
  image?: HTMLImageElement;
  dataUrl?: string;
  file?: File;
}

export interface AssetCategory {
  name: string;
  assets: Asset[];
}

/**
 * List all assets in a book by category
 */
export async function listAssets(
  bookName: string,
  category: string = 'textures'
): Promise<string[]> {
  try {
    const res = await (window.api as any).invoke('list-assets', bookName, category);
    if (!res.success) throw new Error(res.error || 'Failed to list assets');
    return res.data || [];
  } catch (err) {
    console.error('[assetsService] listAssets failed:', err);
    return [];
  }
}

/**
 * Read asset and get data URL
 */
export async function readAsset(bookName: string, relPath: string): Promise<string | null> {
  try {
    const res = await (window.api as any).invoke('read-asset', bookName, relPath);
    if (!res.success) throw new Error(res.error || 'Failed to read asset');
    return res.data || null;
  } catch (err) {
    console.error('[assetsService] readAsset failed:', err);
    return null;
  }
}

/**
 * Load all texture assets for a book
 */
export async function loadTextureAssets(bookName: string): Promise<Asset[]> {
  try {
    const paths = await listAssets(bookName, 'textures');
    
    const assets = await Promise.all(
      paths.map(async (path: string) => {
        const dataUrl = await readAsset(bookName, `assets/textures/${path}`);
        if (dataUrl) {
          const img = new window.Image();
          img.src = dataUrl;
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
          return {
            id: path,
            path,
            name: path.split('/').pop() || path,
            category: 'textures',
            image: img,
            dataUrl
          };
        }
        return null;
      })
    );

    return assets.filter(Boolean) as Asset[];
  } catch (err) {
    console.error('[assetsService] loadTextureAssets failed:', err);
    return [];
  }
}

/**
 * Upload and save a new asset
 */
export async function saveAsset(
  bookName: string,
  file: File,
  category: string = 'textures'
): Promise<{ rel: string; url: string } | null> {
  try {
    const reader = new FileReader();
    return new Promise((resolve) => {
      reader.onload = async (e) => {
        const dataUrl = String(e.target?.result || '');
        try {
          const res = await (window.api as any).invoke(
            'save-asset',
            bookName,
            file.name,
            dataUrl,
            category
          );
          if (!res.success) {
            console.error('[assetsService] save-asset failed:', res.error);
            resolve(null);
          } else {
            resolve(res.data);
          }
        } catch (err) {
          console.error('[assetsService] saveAsset invoke failed:', err);
          resolve(null);
        }
      };
      reader.readAsDataURL(file);
    });
  } catch (err) {
    console.error('[assetsService] saveAsset failed:', err);
    return null;
  }
}

/**
 * Delete an asset
 */
export async function deleteAsset(
  bookName: string,
  relPath: string
): Promise<boolean> {
  try {
    const res = await (window.api as any).invoke('delete-asset', bookName, relPath);
    if (!res.success) {
      console.error('[assetsService] delete-asset failed:', res.error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[assetsService] deleteAsset failed:', err);
    return false;
  }
}

/**
 * Organize assets by category/folder
 */
export function organizeAssets(assets: Asset[]): AssetCategory[] {
  const byCategory = new Map<string, Asset[]>();
  
  assets.forEach((asset) => {
    const pathParts = asset.path.split('/');
    // If nested in folders, use first folder as category; else use root
    const cat = pathParts.length > 1 ? pathParts[0] : 'Uncategorized';
    if (!byCategory.has(cat)) {
      byCategory.set(cat, []);
    }
    byCategory.get(cat)!.push(asset);
  });

  return Array.from(byCategory.entries()).map(([name, assets]) => ({
    name,
    assets: assets.sort((a, b) => a.name.localeCompare(b.name))
  }));
}
