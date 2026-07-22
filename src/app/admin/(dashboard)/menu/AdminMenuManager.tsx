'use client';

import React, { useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { formatPrice } from '@/app/order/[qrToken]/OrderDashboard';
import { Edit2, Trash2, Plus, Save, X, Eye, EyeOff, Loader2 } from 'lucide-react';

interface Category {
  id: string;
  name: string;
  sort_order: number;
}

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  image_url: string | null;
  category_id: string;
  is_available: boolean;
}

interface AdminMenuManagerProps {
  tenantId: string;
  initialCategories: Category[];
  initialItems: MenuItem[];
  tenantColor: string;
  currency: string;
}

export default function AdminMenuManager({
  tenantId,
  initialCategories,
  initialItems,
  tenantColor,
  currency,
}: AdminMenuManagerProps) {
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [items, setItems] = useState<MenuItem[]>(initialItems);

  // Active view tab: 'items' | 'categories'
  const [activeTab, setActiveTab] = useState<'items' | 'categories'>('items');

  // Load States
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Category Edit State
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');

  // Item Form Modal State
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPriceRaw, setItemPriceRaw] = useState(''); // text for decimal entry
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemIsAvailable, setItemIsAvailable] = useState(true);

  // Refetches
  const refetchCategories = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('menu_categories')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('sort_order', { ascending: true });
    if (data) setCategories(data);
  };

  const refetchItems = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('menu_items')
      .select('*')
      .eq('tenant_id', tenantId);
    if (data) setItems(data);
  };

  // CATEGORY OPERATIONS
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();
    
    try {
      const nextSortOrder = categories.length > 0 
        ? Math.max(...categories.map(c => c.sort_order)) + 1 
        : 1;

      const { error } = await supabase
        .from('menu_categories')
        .insert({
          tenant_id: tenantId,
          name: newCategoryName,
          sort_order: nextSortOrder,
        });

      if (error) throw error;
      setNewCategoryName('');
      await refetchCategories();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error adding category');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartEditCategory = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setEditingCategoryName(cat.name);
  };

  const handleSaveCategory = async (catId: string) => {
    if (!editingCategoryName.trim()) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('menu_categories')
        .update({ name: editingCategoryName })
        .eq('id', catId);

      if (error) throw error;
      setEditingCategoryId(null);
      await refetchCategories();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error saving category');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!confirm('Are you sure you want to delete this category? All items inside it will also be deleted!')) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('menu_categories')
        .delete()
        .eq('id', catId);

      if (error) throw error;
      await refetchCategories();
      await refetchItems(); // Since cascade delete might remove items too
    } catch (err: any) {
      setErrorMsg(err.message || 'Error deleting category');
    } finally {
      setIsLoading(false);
    }
  };

  // MENU ITEM OPERATIONS
  const handleOpenAddItem = () => {
    setEditingItemId(null);
    setItemName('');
    setItemDescription('');
    setItemPriceRaw('');
    setItemImageUrl('');
    setItemCategoryId(categories[0]?.id || '');
    setItemIsAvailable(true);
    setIsItemModalOpen(true);
  };

  const handleOpenEditItem = (item: MenuItem) => {
    setEditingItemId(item.id);
    setItemName(item.name);
    setItemDescription(item.description || '');
    setItemPriceRaw((item.price_cents / 100).toFixed(2));
    setItemImageUrl(item.image_url || '');
    setItemCategoryId(item.category_id);
    setItemIsAvailable(item.is_available);
    setIsItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // Validate price
    const parsedPrice = parseFloat(itemPriceRaw);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      setErrorMsg('Price must be a valid positive number.');
      return;
    }
    const priceCents = Math.round(parsedPrice * 100);

    if (!itemCategoryId) {
      setErrorMsg('Please select a category.');
      return;
    }

    setIsLoading(true);
    const supabase = createClient();

    try {
      const payload = {
        tenant_id: tenantId,
        category_id: itemCategoryId,
        name: itemName,
        description: itemDescription || null,
        price_cents: priceCents,
        image_url: itemImageUrl || null,
        is_available: itemIsAvailable,
      };

      if (editingItemId) {
        // Update
        const { error } = await supabase
          .from('menu_items')
          .update(payload)
          .eq('id', editingItemId);
        if (error) throw error;
      } else {
        // Insert
        const { error } = await supabase
          .from('menu_items')
          .insert(payload);
        if (error) throw error;
      }

      setIsItemModalOpen(false);
      await refetchItems();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error saving menu item.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!confirm('Are you sure you want to delete this menu item?')) return;

    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      const { error } = await supabase
        .from('menu_items')
        .delete()
        .eq('id', itemId);

      if (error) throw error;
      await refetchItems();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error deleting menu item.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('menu_items')
      .update({ is_available: !item.is_available })
      .eq('id', item.id);

    if (!error) {
      await refetchItems();
    }
  };

  return (
    <div 
      style={{ '--tenant-primary': tenantColor } as React.CSSProperties} 
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">Menu Manager</h1>
          <p className="text-sm text-slate-500 mt-1">Configure categories and food items displayed on the customer menu.</p>
        </div>
      </div>

      {/* Navigation tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab('items')}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
            activeTab === 'items'
              ? 'border-tenant-primary text-tenant-primary'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Menu Items
        </button>
        <button
          onClick={() => setActiveTab('categories')}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
            activeTab === 'categories'
              ? 'border-tenant-primary text-tenant-primary'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Categories
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-100 text-red-700 rounded-xl text-sm">
          {errorMsg}
        </div>
      )}

      {/* CATEGORIES TAB VIEW */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          {/* New Category Form */}
          <form onSubmit={handleAddCategory} className="bg-white p-5 rounded-2xl border border-slate-200/50 shadow-xs flex gap-3 max-w-md">
            <input
              type="text"
              placeholder="e.g. Desserts, Beverages"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary text-sm bg-slate-50 shadow-inner"
              required
            />
            <button
              type="submit"
              disabled={isLoading}
              className="bg-tenant-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:opacity-90 active:scale-98 transition-all shrink-0 cursor-pointer"
            >
              Add Category
            </button>
          </form>

          {/* Categories List */}
          <div className="bg-white border border-slate-200/50 rounded-2xl shadow-xs overflow-hidden max-w-lg">
            {categories.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">No categories defined yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {categories.map(cat => (
                  <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                    {editingCategoryId === cat.id ? (
                      <input
                        type="text"
                        value={editingCategoryName}
                        onChange={(e) => setEditingCategoryName(e.target.value)}
                        className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-slate-50"
                        autoFocus
                      />
                    ) : (
                      <span className="font-bold text-slate-800 text-sm">{cat.name}</span>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      {editingCategoryId === cat.id ? (
                        <>
                          <button
                            onClick={() => handleSaveCategory(cat.id)}
                            className="text-emerald-600 p-2 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                          >
                            <Save className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingCategoryId(null)}
                            className="text-slate-400 p-2 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => handleStartEditCategory(cat)}
                            className="text-slate-500 hover:text-slate-800 p-2 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="text-red-500 hover:text-red-700 p-2 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ITEMS TAB VIEW */}
      {activeTab === 'items' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              onClick={handleOpenAddItem}
              className="bg-tenant-primary text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-md hover:opacity-90 active:scale-98 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Menu Item</span>
            </button>
          </div>

          {/* Grouped Items List */}
          {categories.map(cat => {
            const catItems = items.filter(i => i.category_id === cat.id);

            return (
              <div key={cat.id} className="space-y-3">
                <h3 className="font-extrabold text-slate-800 text-sm tracking-wide uppercase border-l-4 border-tenant-primary pl-2.5">
                  {cat.name}
                </h3>
                
                {catItems.length === 0 ? (
                  <div className="bg-white/40 p-4 border border-dashed border-slate-200 rounded-2xl text-center text-slate-400 text-xs font-semibold">
                    No items in this category.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {catItems.map(item => (
                      <div 
                        key={item.id} 
                        className={`bg-white border rounded-2xl p-4 flex gap-3 shadow-xs hover:shadow-sm transition-all-custom ${
                          item.is_available ? 'border-slate-100' : 'border-slate-200 opacity-60 bg-slate-50/50'
                        }`}
                      >
                        {item.image_url && (
                          <img 
                            src={item.image_url} 
                            alt={item.name} 
                            className="w-20 h-20 rounded-xl object-cover shrink-0 border border-slate-100"
                          />
                        )}
                        
                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div>
                            <div className="flex justify-between items-start gap-2">
                              <h4 className="font-bold text-slate-800 text-sm leading-tight truncate">{item.name}</h4>
                              <span className="font-extrabold text-slate-800 text-sm">
                                {formatPrice(item.price_cents, currency)}
                              </span>
                            </div>
                            {item.description && (
                              <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                {item.description}
                              </p>
                            )}
                          </div>

                          {/* Item Card Footer Actions */}
                          <div className="flex items-center justify-between mt-3.5 pt-2.5 border-t border-slate-100/60">
                            <button
                              onClick={() => handleToggleAvailability(item)}
                              className={`text-[10px] font-bold px-2 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer ${
                                item.is_available 
                                  ? 'text-emerald-700 bg-emerald-50 border border-emerald-100 hover:bg-emerald-100/50' 
                                  : 'text-slate-500 bg-slate-100 border border-slate-200 hover:bg-slate-200'
                              }`}
                            >
                              {item.is_available ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Available</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Unavailable</span>
                                </>
                              )}
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleOpenEditItem(item)}
                                className="text-slate-500 hover:text-slate-800 p-1.5 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteItem(item.id)}
                                className="text-red-500 hover:text-red-700 p-1.5 hover:bg-slate-50 rounded-lg transition-all cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE/EDIT ITEM MODAL DIALOG */}
      {isItemModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl w-full max-w-md border border-slate-100 overflow-y-auto max-h-[90vh] animate-scale-up">
            <h3 className="font-extrabold text-slate-800 text-lg mb-4">
              {editingItemId ? 'Edit Menu Item' : 'Add New Menu Item'}
            </h3>

            <form onSubmit={handleSaveItem} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-slate-50 shadow-inner"
                  placeholder="e.g. Garlic Bread"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Category
                </label>
                <select
                  value={itemCategoryId}
                  onChange={(e) => setItemCategoryId(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-slate-50 shadow-inner"
                  required
                >
                  <option value="">Select Category</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                    Price ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={itemPriceRaw}
                    onChange={(e) => setItemPriceRaw(e.target.value)}
                    className="w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-slate-50 shadow-inner"
                    placeholder="12.50"
                  />
                </div>
                <div className="flex items-center mt-6">
                  <input
                    type="checkbox"
                    id="isAvailableInput"
                    checked={itemIsAvailable}
                    onChange={(e) => setItemIsAvailable(e.target.checked)}
                    className="h-4.5 w-4.5 text-tenant-primary border-slate-300 rounded focus:ring-tenant-primary mr-2"
                  />
                  <label htmlFor="isAvailableInput" className="text-xs font-bold text-slate-700">
                    Available immediately
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Description
                </label>
                <textarea
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  className="w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-slate-50 shadow-inner min-h-[70px]"
                  placeholder="Describe ingredients or allergen info..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Image URL
                </label>
                <input
                  type="url"
                  value={itemImageUrl}
                  onChange={(e) => setItemImageUrl(e.target.value)}
                  className="w-full text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tenant-primary bg-slate-50 shadow-inner"
                  placeholder="https://images.unsplash.com/..."
                />
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsItemModalOpen(false)}
                  className="flex-1 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 py-2 text-xs font-bold text-white bg-tenant-primary hover:opacity-90 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Item</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
