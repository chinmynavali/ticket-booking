import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { errorResponse } from '@/lib/errors'
import { AppError } from '@/lib/errors'

const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
})

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    // Server-side schema validation
    const parsed = registerSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const { email, password, name } = parsed.data

    // Check for existing user
    const existing = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    })
    if (existing) {
      throw new AppError('An account with this email already exists', 409)
    }

    // Hash password — never store plaintext
    const passwordHash = await bcrypt.hash(password, 12)

    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash,
        name: name.trim(),
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    })

    return Response.json({ user }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
