-- Nuevos estados de un pedido de cambio (Helfer, 23 dic):
--   reemplazada   : el docente lo había aceptado, pero luego aceptó otro horario para la misma clase.
--   sin_respuesta : el docente envió su horario final sin responder el pedido y el horario final no lo incluye.
alter type public.change_request_status add value if not exists 'reemplazada';
alter type public.change_request_status add value if not exists 'sin_respuesta';
