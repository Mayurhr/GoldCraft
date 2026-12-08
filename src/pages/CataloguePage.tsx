import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, Edit3, FolderPlus, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, uploadJewelleryImage } from '../services/api';
import type { Category, MakingChargeType, MetalType, Product, WastageChargeType } from '../types';
import { formatGrams, formatInr, formatStockStatus } from '../utils/format';

export function CataloguePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canManage = user?.role === 'admin' || user?.role === 'manager';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [metalFilter, setMetalFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Product form modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [productName, setProductName] = useState('');
  const [sku, setSku] = useState('');
  const [metalType, setMetalType] = useState<MetalType>('gold');
  const [category, setCategory] = useState('Necklace');
  const [purity, setPurity] = useState('22K');
  const [grossWeight, setGrossWeight] = useState('');
  const [stoneWeight, setStoneWeight] = useState('0');
  const [makingChargeType, setMakingChargeType] = useState<MakingChargeType>('percentage');
  const [makingChargeValue, setMakingChargeValue] = useState('10');
  const [wastageType, setWastageType] = useState<WastageChargeType>('percentage');
  const [wastageValue, setWastageValue] = useState('0');
  const [stoneCharge, setStoneCharge] = useState('0');
  const [stockQuantity, setStockQuantity] = useState('1');
  const [lowStockThreshold, setLowStockThreshold] = useState('2');
  const [costPrice, setCostPrice] = useState('0');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Category Manager modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatMetal, setNewCatMetal] = useState<MetalType>('gold');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (metalFilter) qs.set('metalType', metalFilter);
      if (catFilter) qs.set('category', catFilter);
      if (statusFilter) qs.set('status', statusFilter);
      const [pRes, cRes] = await Promise.all([
        apiRequest<{ products: Product[] }>(`/products?${qs.toString()}`),
        apiRequest<{ categories: Category[] }>('/categories'),
      ]);
      setProducts(pRes.products || []);
      setCategories(cRes.categories || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load catalogue.');
    } finally {
      setLoading(false);
    }
  }, [q, metalFilter, catFilter, statusFilter, toast]);

  useEffect(() => {
    const t = window.setTimeout(load, 150);
    return () => window.clearTimeout(t);
  }, [load]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setProductName('');
    setSku('');
    setMetalType('gold');
    setCategory(categories.find((c) => c.metalType === 'gold')?.name || 'Necklace');
    setPurity('22K');
    setGrossWeight('');
    setStoneWeight('0');
    setMakingChargeType('percentage');
    setMakingChargeValue('10');
    setWastageType('percentage');
    setWastageValue('0');
    setStoneCharge('0');
    setStockQuantity('1');
    setLowStockThreshold('2');
    setCostPrice('0');
    setDescription('');
    setImages([]);
    setFormOpen(true);
  }, [categories]);

  const openEdit = (p: Product) => {
    setEditing(p);
    setProductName(p.productName);
    setSku(p.sku);
    setMetalType(p.metalType);
    setCategory(p.category);
    setPurity(p.purity);
    setGrossWeight(String(p.grossWeight));
    setStoneWeight(String(p.stoneWeight || 0));
    setMakingChargeType(p.makingChargeType);
    setMakingChargeValue(String(p.makingChargeValue || 0));
    setWastageType(p.wastageType || 'percentage');
    setWastageValue(String(p.wastageValue || 0));
    setStoneCharge(String(p.stoneCharge || 0));
    setStockQuantity(String(p.stockQuantity));
    setLowStockThreshold(String(p.lowStockThreshold ?? 2));
    setCostPrice(String(p.costPrice || 0));
    setDescription(p.description || '');
    setImages(p.images || []);
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'new' && canManage && !loading) {
      openCreate();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, canManage, loading, openCreate]);

  const handleUploadImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of Array.from(files).slice(0, 6 - images.length)) {
        const res = await uploadJewelleryImage(file);
        added.push(res.url);
      }
      setImages((prev) => [...prev, ...added].slice(0, 6));
      toast.success('Photo uploaded.');
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        sku: sku.trim() || undefined,
        productName,
        metalType,
        category,
        purity,
        grossWeight: Number(grossWeight),
        stoneWeight: Number(stoneWeight || 0),
        makingChargeType,
        makingChargeValue: Number(makingChargeValue || 0),
        wastageType,
        wastageValue: Number(wastageValue || 0),
        stoneCharge: Number(stoneCharge || 0),
        stockQuantity: Number(stockQuantity || 0),
        lowStockThreshold: Number(lowStockThreshold || 2),
        costPrice: Number(costPrice || 0),
        description,
        images,
      };
      if (editing) {
        await apiRequest(`/products/${editing.id}`, { method: 'PUT', body: payload });
        toast.success('Jewellery piece updated.');
      } else {
        await apiRequest('/products', { method: 'POST', body: payload });
        toast.success('Jewellery piece added to catalogue.');
      }
      setFormOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/products/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Product removed.');
      setDeleteTarget(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await apiRequest('/categories', {
        method: 'POST',
        body: { name: newCatName.trim(), metalType: newCatMetal },
      });
      toast.success('Category added.');
      setNewCatName('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not add category.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await apiRequest(`/categories/${id}`, { method: 'DELETE' });
      toast.success('Category removed.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not delete category.');
    }
  };

  const formCats = categories.filter((c) => c.metalType === metalType);
  const netWeightPreview = Math.max(0, (Number(grossWeight) || 0) - (Number(stoneWeight) || 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            Jewellery Catalogue
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Manage gold and silver designs, weights, making charges, product images, and categories.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3] whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#A67C2E]" />
              <span>Categories</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#D4AF5A]" />
              <span>Add Jewellery</span>
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5DEC9] p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by item name, SKU, or category…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9] focus:outline-none focus:border-[#A67C2E]"
          />
        </div>
        <div className="inline-flex bg-[#F3EFE5] p-0.5 text-xs">
          {[
            { v: '', label: 'All' },
            { v: 'gold', label: 'Gold' },
            { v: 'silver', label: 'Silver' },
          ].map((m) => (
            <button
              key={m.label}
              type="button"
              onClick={() => {
                setMetalFilter(m.v);
                setCatFilter('');
              }}
              className={`px-3 py-1.5 font-medium ${
                metalFilter === m.v ? 'bg-white text-[#111110]' : 'text-[#57534E]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
        >
          <option value="">All Categories</option>
          {categories
            .filter((c) => !metalFilter || c.metalType === metalFilter)
            .map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
        >
          <option value="">All Availability</option>
          <option value="available">In Stock</option>
          <option value="low_stock">Low Stock</option>
          <option value="sold_out">Sold Out</option>
        </select>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-80 bg-white border border-[#E5DEC9]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white border border-[#E5DEC9] p-12 text-center">
          <p className="text-sm text-[#57534E]">No jewellery pieces match your filters.</p>
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 px-4 py-2 text-xs font-medium bg-[#111110] text-white"
            >
              Add First Jewellery Item
            </button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((p) => {
            const st = formatStockStatus(p.status);
            return (
              <article
                key={p.id}
                className="bg-white border border-[#E5DEC9] flex flex-col overflow-hidden"
              >
                <div className="aspect-[4/3] bg-[#F3EFE5] overflow-hidden border-b border-[#E5DEC9]">
                  <SafeImage
                    src={p.images?.[0]}
                    alt={p.productName}
                    fallbackLabel={`${p.metalType === 'gold' ? 'Gold' : 'Silver'} · ${p.purity}`}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-[#78716C] capitalize">
                      {p.metalType} · {p.purity} · {p.category}
                      {p.isDemo ? ' · Demo' : ''}
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[#111110] mt-1 leading-snug">
                      {p.productName}
                    </h3>
                    <p className="num text-[11px] text-[#78716C] mt-0.5">{p.sku}</p>
                    {p.description && (
                      <p className="text-xs text-[#57534E] mt-2 line-clamp-2 leading-relaxed">
                        {p.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#F0EAE0] space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#78716C]">Net / Gross Wt</span>
                      <span className="num font-medium text-[#111110]">
                        {formatGrams(p.netMetalWeight, 2)} / {formatGrams(p.grossWeight, 2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#78716C]">Making Charge</span>
                      <span className="num text-[#1C1917]">
                        {p.makingChargeType === 'percentage'
                          ? `${p.makingChargeValue}%`
                          : p.makingChargeType === 'per_gram'
                            ? `${formatInr(p.makingChargeValue, 0)}/g`
                            : formatInr(p.makingChargeValue, 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#F0EAE0]">
                      <span className={st.className}>
                        {st.label} · <span className="num">{p.stockQuantity} pcs</span>
                      </span>
                      {canManage && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.productName}`}
                            className="p-1.5 text-[#57534E] hover:text-[#111110] hover:bg-[#F3EFE5]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {user?.role === 'admin' && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              aria-label={`Delete ${p.productName}`}
                              className="p-1.5 text-[#57534E] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Jewellery Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Jewellery Piece' : 'Add Jewellery to Catalogue'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Product name *</label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU (auto if blank)</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="GC-G-001"
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Metal type *</label>
              <select
                value={metalType}
                onChange={(e) => {
                  const m = e.target.value as MetalType;
                  setMetalType(m);
                  setPurity(m === 'gold' ? '22K' : '999');
                  setCategory(
                    categories.find((c) => c.metalType === m)?.name ||
                      (m === 'gold' ? 'Necklace' : 'Silver Chain')
                  );
                }}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="gold">Gold</option>
                <option value="silver">Silver</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                {formCats.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Purity *</label>
              <input
                type="text"
                required
                value={purity}
                onChange={(e) => setPurity(e.target.value)}
                placeholder={metalType === 'gold' ? '22K' : '999'}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Gross weight (g) *</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={grossWeight}
                onChange={(e) => setGrossWeight(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stone weight (g)</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={stoneWeight}
                onChange={(e) => setStoneWeight(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] mb-1">Net metal weight</label>
              <div className="px-3 py-2 text-sm num font-semibold bg-[#F3EFE5] border border-[#E5DEC9]">
                {formatGrams(netWeightPreview, 3)}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Making charge</label>
              <div className="flex">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={makingChargeValue}
                  onChange={(e) => setMakingChargeValue(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9]"
                />
                <select
                  value={makingChargeType}
                  onChange={(e) => setMakingChargeType(e.target.value as MakingChargeType)}
                  className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9]"
                >
                  <option value="percentage">%</option>
                  <option value="per_gram">₹/g</option>
                  <option value="fixed">₹</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Wastage</label>
              <div className="flex">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={wastageValue}
                  onChange={(e) => setWastageValue(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 text-sm num bg-[#FAF8F3] border border-r-0 border-[#E5DEC9]"
                />
                <select
                  value={wastageType}
                  onChange={(e) => setWastageType(e.target.value as WastageChargeType)}
                  className="px-2 py-2 text-xs bg-[#F3EFE5] border border-[#E5DEC9]"
                >
                  <option value="percentage">%</option>
                  <option value="weight">g</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stone charge (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={stoneCharge}
                onChange={(e) => setStoneCharge(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Stock quantity *</label>
              <input
                type="number"
                min="0"
                required
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Low-stock alert at</label>
              <input
                type="number"
                min="0"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cost price (₹, opt.)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5">Product images (up to 6)</label>
            <div className="flex flex-wrap items-center gap-3">
              {images.map((url, idx) => (
                <div key={idx} className="relative w-16 h-16 border border-[#E5DEC9] group">
                  <SafeImage src={url} alt="Product" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute inset-0 bg-black/55 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {images.length < 6 && (
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9] cursor-pointer hover:bg-[#F3EFE5]">
                  <Camera className="w-3.5 h-3.5 text-[#A67C2E]" />
                  <span>{uploading ? 'Uploading…' : 'Upload Photos'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => handleUploadImages(e.target.files)}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add to Catalogue'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Manager Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Manage Jewellery Categories"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <select
              value={newCatMetal}
              onChange={(e) => setNewCatMetal(e.target.value as MetalType)}
              className="px-2.5 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
            >
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
            </select>
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category name…"
              className="flex-1 px-3 py-2 text-xs bg-[#FAF8F3] border border-[#E5DEC9]"
            />
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium bg-[#111110] text-white"
            >
              Add
            </button>
          </form>

          <div className="grid grid-cols-2 gap-4 pt-2 max-h-72 overflow-y-auto text-xs">
            {(['gold', 'silver'] as const).map((m) => (
              <div key={m}>
                <h4 className="font-semibold text-[#111110] capitalize pb-2 border-b border-[#E5DEC9]">
                  {m} Categories
                </h4>
                <ul className="divide-y divide-[#F0EAE0]">
                  {categories
                    .filter((c) => c.metalType === m)
                    .map((c) => (
                      <li key={c.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-[#1C1917] truncate">{c.name}</span>
                        {user?.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(c.id)}
                            className="text-[#78716C] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Jewellery Product"
        message={`Remove "${deleteTarget?.productName}" (${deleteTarget?.sku}) from the catalogue? Existing finalized invoices will not be affected.`}
        confirmLabel="Delete Product"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
