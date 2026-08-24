/**
 * GET  /api/admin/venues — List all venues
 * POST /api/admin/venues — Create a venue
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

const createVenueSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().optional(),
  address: z.string().min(5),
  city: z.string().min(2),
  imageUrl: z.string().url().optional(),
  categories: z.array(z.object({
    name: z.string().min(1),
    color: z.string().regex(/^#([0-9a-fA-F]{3}){1,2}$/, 'Valid hex color required'),
    sortOrder: z.number().int().default(0),
  })).optional(),
  layout: z.object({
    rows: z.array(z.string().min(1)),
    seatsPerRow: z.number().int().min(1).max(50),
    rowCategoryMap: z.record(z.string()),
  }).optional(),
})

export async function GET() {
  try {
    await requireAdmin()

    const venues = await prisma.venue.findMany({
      include: {
        seatCategories: {
          orderBy: { sortOrder: 'asc' },
        },
        _count: {
          select: { seats: true, events: true },
        },
      },
      orderBy: { name: 'asc' },
    })

    return Response.json({ venues })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin()

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = createVenueSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const { name, description, address, city, imageUrl, categories, layout } = parsed.data

    const venue = await prisma.$transaction(async (tx) => {
      // 1. Create Venue
      const v = await tx.venue.create({
        data: {
          name,
          description,
          address,
          city,
          imageUrl,
        },
      })

      // 2. Create Categories if provided
      const categoryMap = new Map<string, string>() // name -> id
      if (categories && categories.length > 0) {
        for (const cat of categories) {
          const createdCat = await tx.seatCategory.create({
            data: {
              venueId: v.id,
              name: cat.name,
              color: cat.color,
              sortOrder: cat.sortOrder,
            },
          })
          categoryMap.set(cat.name, createdCat.id)
        }
      }

      // 3. Create Seats if layout provided
      if (layout && layout.rows.length > 0 && layout.seatsPerRow > 0) {
        const defaultCatId = Array.from(categoryMap.values())[0]
        const seatsData: Array<{
          venueId: string
          categoryId: string
          row: string
          number: number
          label: string
        }> = []

        for (const row of layout.rows) {
          const catName = layout.rowCategoryMap[row]
          const catId = (catName && categoryMap.get(catName)) || defaultCatId
          if (!catId) continue

          for (let num = 1; num <= layout.seatsPerRow; num++) {
            seatsData.push({
              venueId: v.id,
              categoryId: catId,
              row,
              number: num,
              label: `${row}${num}`,
            })
          }
        }

        if (seatsData.length > 0) {
          await tx.seat.createMany({
            data: seatsData,
          })
        }
      }

      return tx.venue.findUnique({
        where: { id: v.id },
        include: {
          seatCategories: true,
          _count: { select: { seats: true, events: true } },
        },
      })
    })

    return Response.json({ venue }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
