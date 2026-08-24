'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { io, Socket } from 'socket.io-client'

export interface SeatData {
  showSeatId: string
  status: 'AVAILABLE' | 'HELD' | 'BOOKED'
  row: string
  number: number
  label: string
  category: {
    id: string
    name: string
    color: string
    price: number
  }
}

interface SeatMapProps {
  eventId: string
  initialSeatMap: Record<string, SeatData[]>
  onSelectionChange: (selectedIds: string[]) => void
}

export default function SeatMap({ eventId, initialSeatMap, onSelectionChange }: SeatMapProps) {
  const [seatMap, setSeatMap] = useState<Record<string, SeatData[]>>(initialSeatMap)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  
  // Realtime connection
  useEffect(() => {
    // Only connect in browser
    if (typeof window === 'undefined') return

    const socketUrl = process.env.NEXT_PUBLIC_WS_URL || window.location.origin
    const socket: Socket = io(socketUrl, { path: '/api/socket' })

    socket.on('connect', () => {
      socket.emit('join:event', eventId)
      setError(null)
    })

    socket.on('connect_error', () => {
      // Fallback: socket failed, we should probably poll here, but for now we just show a subtle warning
      console.warn('Realtime connection failed, falling back to static map')
    })

    socket.on('seat:update', (payload: { showSeatId: string; status: 'AVAILABLE' | 'HELD' | 'BOOKED' }) => {
      setSeatMap(prev => {
        const next = { ...prev }
        let found = false
        for (const row in next) {
          const seatIndex = next[row].findIndex(s => s.showSeatId === payload.showSeatId)
          if (seatIndex !== -1) {
            next[row] = [...next[row]]
            next[row][seatIndex] = { ...next[row][seatIndex], status: payload.status }
            found = true
            break
          }
        }
        return found ? next : prev
      })

      // If a seat we selected was booked/held by someone else, deselect it
      if (payload.status !== 'AVAILABLE') {
        setSelectedIds(prev => {
          if (prev.has(payload.showSeatId)) {
            const next = new Set(prev)
            next.delete(payload.showSeatId)
            return next
          }
          return prev
        })
      }
    })

    return () => {
      socket.emit('leave:event', eventId)
      socket.disconnect()
    }
  }, [eventId])

  // Notify parent of selection changes
  useEffect(() => {
    onSelectionChange(Array.from(selectedIds))
  }, [selectedIds, onSelectionChange])

  const toggleSeat = useCallback((seat: SeatData) => {
    if (seat.status !== 'AVAILABLE') return

    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(seat.showSeatId)) {
        next.delete(seat.showSeatId)
      } else {
        if (next.size >= 10) {
          setError('You can select a maximum of 10 seats')
          setTimeout(() => setError(null), 3000)
          return prev
        }
        next.add(seat.showSeatId)
      }
      return next
    })
  }, [])

  const rows = Object.keys(seatMap).sort()

  const { totalPrice, categoriesMap } = useMemo(() => {
    let total = 0
    const catMap = new Map<string, { color: string, name: string, price: number }>()
    
    for (const row in seatMap) {
      for (const seat of seatMap[row]) {
        if (!catMap.has(seat.category.id)) {
          catMap.set(seat.category.id, {
            color: seat.category.color,
            name: seat.category.name,
            price: seat.category.price
          })
        }
        if (selectedIds.has(seat.showSeatId)) {
          total += seat.category.price
        }
      }
    }
    return { totalPrice: total, categoriesMap: catMap }
  }, [seatMap, selectedIds])

  return (
    <div className="flex flex-col md:flex-row gap-8">
      {/* Map Area */}
      <div className="flex-1 bg-white p-8 rounded-sm shadow-inner border border-gold-light/20 overflow-x-auto relative">
        {error && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-burgundy text-ivory px-4 py-2 text-sm font-semibold shadow-md z-10 rounded-sm">
            {error}
          </div>
        )}
        
        <div className="min-w-max">
          {/* Stage indicator */}
          <div className="mb-12 text-center">
            <div className="h-2 w-3/4 mx-auto bg-gradient-to-r from-transparent via-gold to-transparent rounded-full mb-2"></div>
            <span className="text-xs tracking-[0.3em] text-charcoal-soft uppercase font-semibold">Stage</span>
          </div>

          <div className="flex flex-col gap-4">
            {rows.map(row => (
              <div key={row} className="flex items-center gap-6 justify-center">
                <div className="w-6 text-center font-display font-bold text-gold-light">{row}</div>
                <div className="flex gap-2">
                  {seatMap[row].map(seat => {
                    const isSelected = selectedIds.has(seat.showSeatId)
                    const isAvailable = seat.status === 'AVAILABLE'
                    
                    let bgStyle = {}
                    let borderClass = 'border-2'
                    
                    if (isSelected) {
                      bgStyle = { backgroundColor: '#B8860B' } // Gold
                      borderClass = 'border-[#B8860B] ring-2 ring-offset-2 ring-gold'
                    } else if (seat.status === 'HELD') {
                      bgStyle = { backgroundColor: '#E5E7EB' } // Gray
                      borderClass = 'border-[#D1D5DB] opacity-60 cursor-not-allowed'
                    } else if (seat.status === 'BOOKED') {
                      bgStyle = { backgroundColor: '#4A1019' } // Burgundy dark
                      borderClass = 'border-[#4A1019] opacity-80 cursor-not-allowed'
                    } else {
                      // Available
                      bgStyle = { backgroundColor: '#F5F0E8', borderColor: seat.category.color }
                      borderClass = `border-[${seat.category.color}] hover:shadow-md cursor-pointer transition-transform hover:scale-110`
                    }

                    return (
                      <button
                        key={seat.showSeatId}
                        onClick={() => toggleSeat(seat)}
                        disabled={!isAvailable}
                        style={bgStyle}
                        className={`w-10 h-10 rounded-t-lg rounded-b-sm flex items-center justify-center text-xs font-medium transition-all ${borderClass}`}
                        aria-label={`Row ${seat.row} Seat ${seat.number} - ${seat.category.name} - ${seat.status}`}
                        title={`Row ${seat.row} Seat ${seat.number}\n${seat.category.name} - ₹${seat.category.price}\nStatus: ${seat.status}`}
                      >
                        <span className={isSelected ? 'text-ivory' : (isAvailable ? 'text-charcoal-soft' : 'text-transparent')}>
                          {seat.number}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="w-6 text-center font-display font-bold text-gold-light">{row}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div className="w-full md:w-80 flex flex-col gap-6">
        {/* Legend */}
        <div className="card-luxury p-6">
          <h3 className="font-display text-lg text-burgundy mb-4 border-b border-gold-light/30 pb-2">Legend</h3>
          <div className="space-y-3 text-sm">
            {Array.from(categoriesMap.values()).map(cat => (
              <div key={cat.name} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 rounded-sm border-2" style={{ borderColor: cat.color, backgroundColor: '#F5F0E8' }}></div>
                  <span className="font-medium">{cat.name}</span>
                </div>
                <span className="text-charcoal-soft font-semibold">₹{cat.price}</span>
              </div>
            ))}
            <div className="pt-3 mt-3 border-t border-gold-light/20 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-4 h-4 rounded-sm bg-[#B8860B]"></div>
                <span>Selected by you</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-4 h-4 rounded-sm bg-[#E5E7EB] border-2 border-[#D1D5DB]"></div>
                <span className="text-charcoal-soft">Held by others</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-4 h-4 rounded-sm bg-[#4A1019]"></div>
                <span className="text-charcoal-soft">Booked</span>
              </div>
            </div>
          </div>
        </div>

        {/* Selection Summary */}
        <div className="card-luxury p-6 flex flex-col min-h-[200px]">
          <h3 className="font-display text-lg text-burgundy mb-4 border-b border-gold-light/30 pb-2">Your Selection</h3>
          
          {selectedIds.size === 0 ? (
            <p className="text-sm text-charcoal-soft flex-1 flex items-center justify-center italic">
              Please select seats from the map.
            </p>
          ) : (
            <div className="flex-1 flex flex-col">
              <div className="flex justify-between items-end mb-2">
                <span className="text-sm text-charcoal-soft">Tickets</span>
                <span className="font-bold text-lg">{selectedIds.size}</span>
              </div>
              <div className="flex justify-between items-end mb-6">
                <span className="text-sm text-charcoal-soft">Total</span>
                <span className="font-bold text-xl text-burgundy">₹{totalPrice}</span>
              </div>
              
              <p className="text-xs text-charcoal-soft mb-4">
                You will have 10 minutes to complete checkout once you click continue.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
