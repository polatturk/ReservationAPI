/**
 * OpenAPI 3.0 dokümanı — RezervAPI.
 *
 * Bu spesifikasyon src/modules altındaki Zod validation şemalarıyla ve
 * route tanımlarıyla birebir uyumlu tutulmalıdır:
 * - auth.validation.ts    → RegisterRequest / LoginRequest
 * - business.validation.ts → CreateBusinessRequest / CreateServiceRequest
 * - appointment.validation.ts → CreateAppointmentRequest / query parametreleri
 *
 * Swagger UI: GET /api/docs · Ham spec: GET /api/docs.json
 */

const bearerAuth = [{ bearerAuth: [] }] as const;

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
    },
  },
});

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'RezervAPI',
    version: '1.0.0',
    description:
      'Appointment booking REST API for appointment-based businesses. ' +
      'Double-booking is prevented at the database level with a PostgreSQL ' +
      'EXCLUDE constraint; concurrent conflicting requests get `409 SLOT_TAKEN`.',
  },
  servers: [{ url: 'rezervapi.polatturkdev.com', description: 'Production Server' }],
  tags: [
    { name: 'Auth', description: 'Registration, login, current user' },
    { name: 'Businesses', description: 'Businesses and their services' },
    { name: 'Appointments', description: 'Booking, availability, cancellation' },
  ],
  paths: {
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user',
        operationId: 'register',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RegisterRequest' },
            },
          },
        },
        responses: {
          201: {
            description: 'User created; JWT issued',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          400: errorResponse('Validation failed'),
          409: errorResponse('Email is already registered'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in with email and password',
        operationId: 'login',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          200: {
            description: 'JWT issued',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
          400: errorResponse('Validation failed'),
          401: errorResponse('Email or password is incorrect'),
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user',
        operationId: 'me',
        security: bearerAuth,
        responses: {
          200: {
            description: 'Current user',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    user: { $ref: '#/components/schemas/User' },
                  },
                  required: ['user'],
                },
              },
            },
          },
          401: errorResponse('Missing, invalid or expired token'),
        },
      },
    },
    '/api/businesses': {
      get: {
        tags: ['Businesses'],
        summary: 'List businesses (public)',
        operationId: 'listBusinesses',
        responses: {
          200: {
            description: 'Business list with service previews',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/BusinessWithServices' },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ['Businesses'],
        summary: 'Create a business (caller becomes its owner)',
        operationId: 'createBusiness',
        security: bearerAuth,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateBusinessRequest' },
            },
          },
        },
        responses: {
          201: {
            description: 'Business created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Business' },
              },
            },
          },
          400: errorResponse('Validation failed'),
          401: errorResponse('Authentication required'),
        },
      },
    },
    '/api/businesses/{id}': {
      get: {
        tags: ['Businesses'],
        summary: 'Business detail with services (public)',
        operationId: 'getBusiness',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Business detail',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BusinessWithServices' },
              },
            },
          },
          400: errorResponse('Invalid id'),
          404: errorResponse('Business not found'),
        },
      },
    },
    '/api/businesses/{id}/services': {
      get: {
        tags: ['Businesses'],
        summary: 'List services of a business (public)',
        operationId: 'listServices',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Service list',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Service' },
                },
              },
            },
          },
          400: errorResponse('Invalid id'),
          404: errorResponse('Business not found'),
        },
      },
      post: {
        tags: ['Businesses'],
        summary: 'Add a service (owner only)',
        operationId: 'createService',
        security: bearerAuth,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateServiceRequest' },
            },
          },
        },
        responses: {
          201: {
            description: 'Service created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Service' },
              },
            },
          },
          400: errorResponse('Validation failed / invalid id'),
          401: errorResponse('Authentication required'),
          403: errorResponse('Only the business owner can add services'),
          404: errorResponse('Business not found'),
        },
      },
    },
    '/api/businesses/{id}/availability': {
      get: {
        tags: ['Appointments'],
        summary: 'Free slots for a day (public)',
        description:
          '30-minute grid from openHour to closeHour. Slots that do not fit ' +
          'the service duration or overlap an existing BOOKED appointment are excluded.',
        operationId: 'getAvailability',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
          {
            name: 'date',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            example: '2026-12-01',
          },
          {
            name: 'serviceId',
            in: 'query',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Available slot start times',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AvailabilityResponse' },
              },
            },
          },
          400: errorResponse('Validation failed / invalid id'),
          404: errorResponse('Business or service not found'),
        },
      },
    },
    '/api/businesses/{id}/appointments': {
      get: {
        tags: ['Appointments'],
        summary: 'List appointments of a business (owner only)',
        operationId: 'listBusinessAppointments',
        security: bearerAuth,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
          {
            name: 'date',
            in: 'query',
            required: false,
            schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            example: '2026-12-01',
          },
        ],
        responses: {
          200: {
            description: 'Appointment list (chronological)',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Appointment' },
                },
              },
            },
          },
          400: errorResponse('Validation failed / invalid id'),
          401: errorResponse('Authentication required'),
          403: errorResponse('Only the business owner can list appointments'),
          404: errorResponse('Business not found'),
        },
      },
    },
    '/api/appointments': {
      post: {
        tags: ['Appointments'],
        summary: 'Book an appointment',
        description:
          '`endsAt` is computed server-side from the service duration. ' +
          'The slot must be in the future, within business hours and on the ' +
          '30-minute grid. Conflicts are rejected by a database constraint.',
        operationId: 'bookAppointment',
        security: bearerAuth,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateAppointmentRequest' },
            },
          },
        },
        responses: {
          201: {
            description: 'Appointment booked',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Appointment' },
              },
            },
          },
          400: errorResponse('Validation failed / invalid slot'),
          401: errorResponse('Authentication required'),
          404: errorResponse('Business or service not found'),
          409: errorResponse('Slot already taken (SLOT_TAKEN)'),
        },
      },
    },
    '/api/appointments/me': {
      get: {
        tags: ['Appointments'],
        summary: 'My appointments',
        operationId: 'listMyAppointments',
        security: bearerAuth,
        responses: {
          200: {
            description: 'Appointments of the current user (newest first)',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Appointment' },
                },
              },
            },
          },
          401: errorResponse('Authentication required'),
        },
      },
    },
    '/api/appointments/{id}/cancel': {
      patch: {
        tags: ['Appointments'],
        summary: 'Cancel an appointment (customer or business owner)',
        operationId: 'cancelAppointment',
        security: bearerAuth,
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Appointment cancelled; the slot is bookable again',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Appointment' },
              },
            },
          },
          400: errorResponse('Invalid id'),
          401: errorResponse('Authentication required'),
          403: errorResponse('Neither the customer nor the business owner'),
          404: errorResponse('Appointment not found'),
          409: errorResponse('Only booked appointments can be cancelled'),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste the JWT returned by /api/auth/register or /api/auth/login',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          email: { type: 'string', format: 'email', example: 'me@demo.dev' },
          name: { type: 'string', example: 'Me' },
          role: { type: 'string', enum: ['CUSTOMER', 'ADMIN'], example: 'CUSTOMER' },
        },
        required: ['id', 'email', 'name', 'role'],
      },
      RegisterRequest: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email', example: 'me@demo.dev' },
          password: { type: 'string', minLength: 8, example: 'password123' },
          name: { type: 'string', minLength: 1, example: 'Me' },
        },
        required: ['email', 'password', 'name'],
      },
      LoginRequest: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email', example: 'me@demo.dev' },
          password: { type: 'string', minLength: 1, example: 'password123' },
        },
        required: ['email', 'password'],
      },
      AuthResponse: {
        type: 'object',
        properties: {
          token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIs...' },
          user: { $ref: '#/components/schemas/User' },
        },
        required: ['token', 'user'],
      },
      Business: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Rezerv Studio' },
          ownerId: { type: 'integer', example: 1 },
          openHour: { type: 'integer', minimum: 0, maximum: 23, example: 9 },
          closeHour: { type: 'integer', minimum: 1, maximum: 24, example: 17 },
          createdAt: { type: 'string', format: 'date-time' },
        },
        required: ['id', 'name', 'ownerId', 'openHour', 'closeHour', 'createdAt'],
      },
      BusinessWithServices: {
        allOf: [
          { $ref: '#/components/schemas/Business' },
          {
            type: 'object',
            properties: {
              services: {
                type: 'array',
                items: { $ref: '#/components/schemas/Service' },
              },
            },
          },
        ],
      },
      CreateBusinessRequest: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, example: 'Rezerv Studio' },
          openHour: {
            type: 'integer',
            minimum: 0,
            maximum: 23,
            default: 9,
          },
          closeHour: {
            type: 'integer',
            minimum: 1,
            maximum: 24,
            default: 17,
            description: 'Must be greater than openHour',
          },
        },
        required: ['name'],
      },
      Service: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          businessId: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Haircut' },
          durationMinutes: { type: 'integer', minimum: 1, maximum: 480, example: 30 },
          priceCents: { type: 'integer', minimum: 0, example: 25000 },
        },
        required: ['id', 'businessId', 'name', 'durationMinutes', 'priceCents'],
      },
      CreateServiceRequest: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, example: 'Haircut' },
          durationMinutes: { type: 'integer', minimum: 1, maximum: 480, example: 30 },
          priceCents: { type: 'integer', minimum: 0, example: 25000 },
        },
        required: ['name', 'durationMinutes', 'priceCents'],
      },
      Appointment: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          businessId: { type: 'integer', example: 1 },
          serviceId: { type: 'integer', example: 1 },
          customerId: { type: 'integer', example: 2 },
          startsAt: { type: 'string', format: 'date-time', example: '2026-12-01T10:00:00.000Z' },
          endsAt: { type: 'string', format: 'date-time', example: '2026-12-01T10:30:00.000Z' },
          status: {
            type: 'string',
            enum: ['BOOKED', 'CANCELLED', 'COMPLETED'],
            example: 'BOOKED',
          },
          createdAt: { type: 'string', format: 'date-time' },
        },
        required: ['id', 'businessId', 'serviceId', 'customerId', 'startsAt', 'endsAt', 'status'],
      },
      CreateAppointmentRequest: {
        type: 'object',
        properties: {
          businessId: { type: 'integer', minimum: 1, example: 1 },
          serviceId: { type: 'integer', minimum: 1, example: 1 },
          startsAt: {
            type: 'string',
            format: 'date-time',
            example: '2026-12-01T10:00:00.000Z',
            description: 'Must be in the future, within business hours, on the 30-minute grid',
          },
        },
        required: ['businessId', 'serviceId', 'startsAt'],
      },
      AvailabilityResponse: {
        type: 'object',
        properties: {
          slots: {
            type: 'array',
            items: { type: 'string', example: '10:00' },
          },
        },
        required: ['slots'],
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: {
                type: 'string',
                example: 'SLOT_TAKEN',
                description:
                  'UNAUTHORIZED, FORBIDDEN, NOT_FOUND, VALIDATION_ERROR, INVALID_SLOT, ' +
                  'SLOT_TAKEN, INVALID_STATE, DUPLICATE, INVALID_CREDENTIALS, INVALID_JSON, INTERNAL',
              },
              message: { type: 'string', example: 'Time slot is no longer available' },
              details: {
                description: 'Present on VALIDATION_ERROR (Zod field errors)',
              },
            },
            required: ['code', 'message'],
          },
        },
        required: ['error'],
      },
    },
  },
} as const;
