import { ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException, HttpStatus, Logger, type ValidationError } from "@nestjs/common";

/** Nombres de campo legibles para los mensajes de validación. */
const FIELDS: Record<string, string> = {
  name: "El nombre", displayName: "El nombre visible", username: "El usuario", password: "La contraseña",
  phone: "El teléfono", address: "La dirección", taxId: "El NIT", role: "El rol", sku: "El código",
  quantity: "La cantidad", amount: "El monto", reason: "El motivo", notes: "Las observaciones",
  unitPrice: "El precio", unitCost: "El costo", stock: "La existencia", lowStockAt: "El stock mínimo",
  customerId: "El cliente", supplierId: "El proveedor", productId: "El producto", items: "Los productos",
  dueDate: "La fecha de vencimiento", paidAt: "La fecha de pago", documentDate: "La fecha del documento",
  number: "El número", total: "El total", method: "La forma de pago", paymentMethod: "La forma de pago",
};
const field = (property: string) => FIELDS[property] ?? `El campo «${property}»`;

/** Traduce cada restricción de class-validator; las que no estén aquí usan un mensaje genérico. */
function translate(constraint: string, property: string, args: string[]): string {
  const f = field(property);
  const n = args[0];
  switch (constraint) {
    case "isDefined": case "isNotEmpty": return `${f} es obligatorio.`;
    case "isString": return `${f} debe ser texto.`;
    case "minLength": return `${f} debe tener al menos ${n} caracteres.`;
    case "maxLength": return `${f} no puede tener más de ${n} caracteres.`;
    case "isLength": return `${f} debe tener entre ${n} y ${args[1]} caracteres.`;
    case "isInt": return `${f} debe ser un número entero.`;
    case "isNumber": case "isNumberString": case "isDecimal": return `${f} debe ser un número válido.`;
    case "min": return `${f} debe ser mayor o igual a ${n}.`;
    case "max": return `${f} debe ser menor o igual a ${n}.`;
    case "isPositive": return `${f} debe ser mayor que cero.`;
    case "isEnum": case "isIn": return `${f} no es una opción válida.`;
    case "isDateString": case "isDate": case "isISO8601": return `${f} debe ser una fecha válida.`;
    case "isBoolean": return `${f} debe ser verdadero o falso.`;
    case "isArray": return `${f} debe ser una lista.`;
    case "arrayMinSize": return `${f} debe tener al menos ${n} elemento(s).`;
    case "isEmail": return `${f} debe ser un correo válido.`;
    case "matches": return `${f} tiene un formato no válido.`;
    case "whitelistValidation": return `${f} no está permitido.`;
    default: return `${f} no es válido.`;
  }
}

/** Extrae los valores de los mensajes por defecto en inglés (ej. "longer than or equal to 3 characters" → 3). */
function argsOf(message: string) {
  return [...message.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => m[0]);
}

function collect(errors: ValidationError[], out: string[]) {
  for (const error of errors) {
    // Si el DTO ya define un mensaje en español, se respeta; si no, se traduce.
    for (const [constraint, message] of Object.entries(error.constraints ?? {})) {
      out.push(/[áéíóúñ¿]|^(El|La|Los|Las|Debe|Ingresa|Indica) /.test(message) ? message : translate(constraint, error.property, argsOf(message)));
    }
    if (error.children?.length) collect(error.children, out);
  }
  return out;
}

export function validationExceptionFactory(errors: ValidationError[]) {
  const messages = [...new Set(collect(errors, []))];
  return new BadRequestException({ statusCode: 400, error: "Solicitud no válida", message: messages.length ? messages : ["Los datos enviados no son válidos."] });
}

const STATUS_ES: Partial<Record<number, string>> = {
  400: "Solicitud no válida", 401: "No autorizado", 403: "Acceso denegado", 404: "No encontrado", 405: "Método no permitido",
  409: "Conflicto", 413: "Contenido demasiado grande", 415: "Tipo de contenido no admitido", 429: "Demasiadas solicitudes",
  500: "Error interno", 503: "Servicio no disponible",
};

/** Mensajes que genera el propio framework (Express/NestJS) y que no pasan por el código del sistema. */
function frameworkMessage(status: number, message: string): string | undefined {
  if (/JSON|Unexpected token|Unexpected end/i.test(message) && status === 400) return "El contenido enviado no es un JSON válido.";
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE)/.test(message)) return "La ruta solicitada no existe.";
  if (status === 413 || /too large/i.test(message)) return "El contenido enviado es demasiado grande.";
  if (message === "Forbidden resource") return "No tienes permiso para realizar esta acción.";
  if (message === "Unauthorized") return "Inicia sesión para continuar.";
  if (/^Validation failed/.test(message)) return "Los datos enviados no son válidos.";
  return undefined;
}

/** Garantiza respuestas de error en español con el formato { statusCode, error, message }. */
@Catch()
export class SpanishErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Errores");

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<{ status: (code: number) => { json: (body: unknown) => void } }>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = "Ocurrió un error inesperado. Intenta nuevamente.";

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      const raw = typeof body === "string" ? body : (body as { message?: string | string[] }).message ?? exception.message;
      message = Array.isArray(raw) ? raw : frameworkMessage(status, raw) ?? raw;
    } else if (typeof exception === "object" && exception !== null && "status" in exception && typeof (exception as { status: unknown }).status === "number") {
      // Errores del body-parser de Express (JSON mal formado, cuerpo demasiado grande).
      status = (exception as { status: number }).status;
      message = frameworkMessage(status, String((exception as { message?: unknown }).message ?? "")) ?? "La solicitud no es válida.";
    } else {
      this.logger.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
    }

    response.status(status).json({ statusCode: status, error: STATUS_ES[status] ?? "Error", message });
  }
}
