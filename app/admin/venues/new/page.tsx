'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

interface CategoryConfig {
  name: string
  color: string
  sortOrder: number
}

const DEFAULT_CATEGORIES: CategoryConfig[] = [
  { name: 'VIP Box', color: '#6B1A2A', sortOrder: 0 },
  { name: 'Premium Stalls', color: '#B8860B', sortOrder: 1 },
  { name: 'Standard Gallery', color: '#2B5329', sortOrder: 2 },
]

export default function NewVenuePage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Venue form state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [imageUrl, setImageUrl] = useState('')

  // Categories state
  const [categories, setCategories] = useState<CategoryConfig[]>(DEFAULT_CATEGORIES)
  const [newCatName, setNewCatName] = useState('')
  const [newCatColor, setNewCatColor] = useState('#4A1019')

  // Layout configuration state
  const [rowCount, setRowCount] = useState(6)
  const [seatsPerRow, setSeatsPerRow] = useState(10)
  const [rowCategoryMap, setRowCategoryMap] = useState<Record<string, string>>({
    A: 'VIP Box',
    B: 'VIP Box',
    C: 'Premium Stalls',
    D: 'Premium Stalls',
    E: 'Standard Gallery',
    F: 'Standard Gallery',
  })

  // Compute row letters from count
  const rows = Array.from({ length: rowCount }, (_, i) => String.fromCharCode(65 + i))

  const handleRowCountChange = (count: number) => {
    setRowCount(count)
    const newRows = Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i))
    const updatedMap: Record<string, string> = { ...rowCategoryMap }
    newRows.forEach((r, index) => {
      if (!updatedMap[r]) {
        // default assigning
        if (index < 2) updatedMap[r] = categories[0]?.name ?? 'Standard'
        else if (index < 4) updatedMap[r] = categories[1]?.name ?? 'Standard'
        else updatedMap[r] = categories[2]?.name ?? categories[0]?.name ?? 'Standard'
      }
    })
    setRowCategoryMap(updatedMap)
  }

  const handleRowCategoryChange = (row: string, categoryName: string) => {
    setRowCategoryMap((prev) => ({ ...prev, [row]: categoryName }))
  }

  const addCategory = () => {
    if (!newCatName.trim()) return
    const cat: CategoryConfig = {
      name: newCatName.trim(),
      color: newCatColor,
      sortOrder: categories.length,
    }
    setCategories([...categories, cat])
    setNewCatName('')
  }

  const removeCategory = (index: number) => {
    if (categories.length <= 1) return
    const removed = categories[index]
    const updated = categories.filter((_, i) => i !== index)
    setCategories(updated)

    // Remap rows using removed category
    const replacement = updated[0].name
    const updatedMap = { ...rowCategoryMap }
    Object.keys(updatedMap).forEach((r) => {
      if (updatedMap[r] === removed.name) {
        updatedMap[r] = replacement
      }
    })
    setRowCategoryMap(updatedMap)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const payload = {
        name,
        description: description || undefined,
        address,
        city,
        imageUrl: imageUrl || undefined,
        categories,
        layout: {
          rows,
          seatsPerRow,
          rowCategoryMap,
        },
      }

      const res = await fetch('/api/admin/venues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to create venue')
      }

      router.push('/admin/venues')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create venue')
      setLoading(false)
    }
  }

  const totalSeats = rowCount * seatsPerRow

  return (
    <div className="max-w-6xl mx-auto px-4 py-12">
      <div className="mb-8 border-b border-gold-light/30 pb-4">
        <Link href="/admin/venues" className="text-xs uppercase tracking-wider text-gold hover:text-burgundy font-bold mb-2 inline-block">
          ← Back to Venues
        </Link>
        <h1 className="text-4xl text-burgundy font-display">Create Venue & Seat Layout</h1>
        <p className="text-charcoal-soft text-sm mt-1 font-light">
          Design your venue structure, define seat categories, and generate physical seat grids.
        </p>
      </div>

      {error && (
        <div className="mb-8 bg-red-100 border border-red-300 text-red-800 p-4 rounded text-sm font-semibold">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-12">
        {/* Section 1: Venue Details */}
        <div className="card-luxury p-8">
          <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-2">
            1. Venue Overview
          </h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Venue Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Royal Opera Hall"
                className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                City *
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Mumbai"
                className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Physical Address *
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. 45 Heritage Avenue, Kala Ghoda"
                className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Venue Image URL (Optional)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://images.unsplash.com/photo-..."
                className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Description (Optional)
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe venue acoustic features, accessibility, history..."
                className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Seat Categories */}
        <div className="card-luxury p-8">
          <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-2">
            2. Seat Categories & Colors
          </h2>
          <p className="text-sm text-charcoal-soft mb-6 font-light">
            Seat categories allow organisers to set tiered pricing (e.g. VIP vs Standard).
          </p>

          <div className="flex flex-wrap gap-4 mb-6">
            {categories.map((cat, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 bg-ivory p-3 rounded border border-gold-light/40 shadow-sm"
              >
                <div className="w-5 h-5 rounded-full border border-charcoal/20" style={{ backgroundColor: cat.color }} />
                <span className="font-bold text-sm text-burgundy">{cat.name}</span>
                {categories.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCategory(idx)}
                    className="text-xs text-red-600 hover:text-red-800 font-bold ml-2"
                    title="Remove Category"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 bg-ivory/40 p-4 border border-gold-light/20 rounded">
            <input
              type="text"
              placeholder="Category Name (e.g. Royal Balcony)"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="bg-white border border-gold-light/40 px-3 py-2 text-sm rounded focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-charcoal-soft">Color:</label>
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                className="w-9 h-9 p-0.5 rounded cursor-pointer border border-gold-light/40"
              />
            </div>
            <button
              type="button"
              onClick={addCategory}
              className="btn-outline text-xs uppercase tracking-wider !py-2 !px-4"
            >
              + Add Category
            </button>
          </div>
        </div>

        {/* Section 3: Seat Layout Generator & Preview */}
        <div className="card-luxury p-8">
          <div className="flex justify-between items-center mb-6 border-b border-gold-light/20 pb-2">
            <h2 className="text-2xl font-display text-burgundy">3. Seat Map Layout Generator</h2>
            <div className="bg-gold-pale/60 text-burgundy font-bold text-xs uppercase tracking-wider px-3 py-1.5 border border-gold-light/50 rounded">
              {totalSeats} Total Seats ({rowCount} Rows × {seatsPerRow} Seats)
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6 mb-8 bg-ivory/40 p-6 rounded border border-gold-light/20">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Number of Rows (A to {String.fromCharCode(64 + rowCount)})
              </label>
              <input
                type="range"
                min="2"
                max="12"
                value={rowCount}
                onChange={(e) => handleRowCountChange(parseInt(e.target.value))}
                className="w-full accent-burgundy"
              />
              <span className="text-sm font-semibold text-burgundy mt-1 inline-block">{rowCount} Rows</span>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                Seats Per Row (1 to {seatsPerRow})
              </label>
              <input
                type="range"
                min="4"
                max="20"
                value={seatsPerRow}
                onChange={(e) => setSeatsPerRow(parseInt(e.target.value))}
                className="w-full accent-burgundy"
              />
              <span className="text-sm font-semibold text-burgundy mt-1 inline-block">{seatsPerRow} Seats per row</span>
            </div>
          </div>

          {/* Row-to-Category assignment */}
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-3">
              Assign Category to Each Row
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {rows.map((row) => (
                <div key={row} className="bg-white p-2.5 rounded border border-gold-light/30">
                  <span className="block text-xs font-bold text-burgundy mb-1">Row {row}</span>
                  <select
                    value={rowCategoryMap[row] || categories[0]?.name}
                    onChange={(e) => handleRowCategoryChange(row, e.target.value)}
                    className="w-full text-xs bg-ivory/50 border border-gold-light/30 p-1.5 rounded focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.name} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Live Seat Map Preview */}
          <div className="bg-white p-6 rounded border border-gold-light/30 overflow-x-auto">
            <p className="text-center text-xs font-bold uppercase tracking-widest text-charcoal-soft mb-6">
              Live Layout Preview
            </p>
            <div className="mb-8 text-center">
              <div className="h-1.5 w-1/2 mx-auto bg-gradient-to-r from-transparent via-gold to-transparent rounded-full mb-1"></div>
              <span className="text-[10px] tracking-[0.3em] text-charcoal-soft uppercase font-bold">Stage</span>
            </div>

            <div className="flex flex-col gap-3 min-w-max items-center">
              {rows.map((row) => {
                const catName = rowCategoryMap[row] || categories[0]?.name
                const cat = categories.find((c) => c.name === catName) || categories[0]
                return (
                  <div key={row} className="flex items-center gap-4">
                    <span className="w-5 text-center font-bold text-xs text-gold">{row}</span>
                    <div className="flex gap-1.5">
                      {Array.from({ length: seatsPerRow }, (_, i) => i + 1).map((num) => (
                        <div
                          key={num}
                          style={{ borderColor: cat.color, backgroundColor: '#FDFBF7' }}
                          className="w-7 h-7 rounded-t rounded-b-xs border-2 flex items-center justify-center text-[10px] font-semibold text-charcoal-soft shadow-xs"
                          title={`Row ${row} Seat ${num} (${cat.name})`}
                        >
                          {num}
                        </div>
                      ))}
                    </div>
                    <span className="w-5 text-center font-bold text-xs text-gold">{row}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end gap-4">
          <Link href="/admin/venues" className="btn-outline">
            Cancel
          </Link>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Creating Venue & Layout...' : 'Save Venue & Layout'}
          </button>
        </div>
      </form>
    </div>
  )
}
