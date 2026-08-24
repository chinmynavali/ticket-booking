import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  console.log('Clearing database...')
  // Order matters for foreign keys
  await prisma.cancellation.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.bookingSeat.deleteMany()
  await prisma.booking.deleteMany()
  await prisma.waitlistOffer.deleteMany()
  await prisma.waitlistEntry.deleteMany()
  await prisma.seatHold.deleteMany()
  await prisma.showSeat.deleteMany()
  await prisma.eventSeatCategory.deleteMany()
  await prisma.event.deleteMany()
  await prisma.seat.deleteMany()
  await prisma.seatCategory.deleteMany()
  await prisma.venue.deleteMany()
  await prisma.emailLog.deleteMany()
  await prisma.user.deleteMany()

  console.log('Creating users...')
  const passwordHash = await bcrypt.hash('password123', 12)

  const admin = await prisma.user.create({
    data: {
      email: 'admin@stagecraft.com',
      passwordHash,
      name: 'Admin User',
      role: 'ADMIN',
    },
  })

  const organiser = await prisma.user.create({
    data: {
      email: 'organiser@stagecraft.com',
      passwordHash,
      name: 'Event Organiser',
      role: 'ORGANISER',
    },
  })

  const customer1 = await prisma.user.create({
    data: {
      email: 'customer1@example.com',
      passwordHash,
      name: 'Alice Customer',
      role: 'CUSTOMER',
    },
  })

  const customer2 = await prisma.user.create({
    data: {
      email: 'customer2@example.com',
      passwordHash,
      name: 'Bob Customer',
      role: 'CUSTOMER',
    },
  })

  console.log('Creating venue and seats...')
  const venue = await prisma.venue.create({
    data: {
      name: 'The Grand Heritage Theatre',
      description: 'A luxurious historical venue for premium performances.',
      address: '123 Heritage Row',
      city: 'Metropolis',
      imageUrl: 'https://images.unsplash.com/photo-1507676184212-d0330a15233c?q=80&w=2000&auto=format&fit=crop',
    },
  })

  const premiumCat = await prisma.seatCategory.create({
    data: {
      venueId: venue.id,
      name: 'PREMIUM',
      color: '#D4AF37', // Gold
      sortOrder: 1,
    },
  })

  const standardCat = await prisma.seatCategory.create({
    data: {
      venueId: venue.id,
      name: 'STANDARD',
      color: '#F5F0E8', // Ivory
      sortOrder: 2,
    },
  })

  // Create a 5x10 seat layout
  const seatData = []
  const rows = ['A', 'B', 'C', 'D', 'E']
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    const categoryId = r < 2 ? premiumCat.id : standardCat.id // First two rows Premium
    for (let number = 1; number <= 10; number++) {
      seatData.push({
        venueId: venue.id,
        categoryId,
        row,
        number,
        label: `${row}${number}`,
      })
    }
  }

  await prisma.seat.createMany({ data: seatData })
  const seats = await prisma.seat.findMany({ where: { venueId: venue.id } })

  console.log('Creating event and show seats...')
  const event = await prisma.event.create({
    data: {
      venueId: venue.id,
      organiserId: organiser.id,
      title: 'A Night of Classical Mastery',
      description: 'Experience an unforgettable evening of classical music in our heritage venue.',
      type: 'CONCERT',
      status: 'PUBLISHED',
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
      imageUrl: 'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?q=80&w=2000&auto=format&fit=crop',
      totalSeats: seats.length,
      eventSeatCategories: {
        create: [
          { categoryId: premiumCat.id, price: 1500.00 },
          { categoryId: standardCat.id, price: 500.00 },
        ],
      },
    },
  })

  await prisma.showSeat.createMany({
    data: seats.map((seat) => ({
      eventId: event.id,
      seatId: seat.id,
      status: 'AVAILABLE',
    })),
  })

  console.log('Setting up waitlist demo scenario...')
  // Make Premium category "sold out" by booking all its seats
  const premiumShowSeats = await prisma.showSeat.findMany({
    where: {
      eventId: event.id,
      seat: { categoryId: premiumCat.id },
    },
  })

  // Simulate bookings to fill it up
  await prisma.showSeat.updateMany({
    where: { id: { in: premiumShowSeats.map((s) => s.id) } },
    data: { status: 'BOOKED' },
  })

  // Add customer2 to the waitlist for Premium
  await prisma.waitlistEntry.create({
    data: {
      userId: customer2.id,
      eventId: event.id,
      categoryId: premiumCat.id,
      status: 'WAITING',
    },
  })

  console.log('Seed completed successfully.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
