export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Falta configurar GEMINI_API_KEY en Vercel' });
  }

  try {
    const { imagenBase64, mimeType, tipo, textoSolicitud } = req.body;

    let parts = [];

    if (tipo === 'texto_solicitud') {
      if (!textoSolicitud) {
        return res.status(400).json({ error: 'No se recibió texto para analizar' });
      }
      const promptTexto = `Eres un asistente de almacén y compras para una empresa de ingeniería y obras (PROINCA).
Analiza este mensaje de WhatsApp de una solicitud de materiales y extrae todos los datos.
Devuelve ÚNICAMENTE un JSON válido (sin texto adicional ni markdown) con esta estructura exacta:
{
  "obra": "nombre de la obra y planta si aparece (ej: ADECUACIÓN DE BAÑO - PLANTA SUPERENVASES)",
  "solicitante": "nombre de quien solicita (ej: Ing. Yanexys)",
  "tiempo_requerido": "si dice urgente o hoy devuelve 'Urgente (Hoy)', si no '24 a 48 horas'",
  "fecha_limite": "si hay una fecha en el texto devuélvela en formato YYYY-MM-DD, si no vacío",
  "notas_solicitud": "incluye Código, Planta, Supervisora u otros datos relevantes que estén en el mensaje",
  "items": [
    {
      "cantidad": numero_entero_o_decimal,
      "unidad": "unidad de medida (ej: Unidad, Metro, Saco, Caja, Pieza, Par, etc.)",
      "descripcion": "descripción clara del material"
    }
  ]
}

Mensaje a analizar:
${textoSolicitud}`;
      parts = [{ text: promptTexto }];
    } else {
      if (!imagenBase64) {
        return res.status(400).json({ error: 'No se recibió ninguna imagen' });
      }
      const promptFoto = tipo === 'factura'
        ? `Analiza esta foto de una factura, recibo o compra de materiales. Devuelve ÚNICAMENTE un JSON válido (sin texto adicional ni bloques markdown) con estas claves exactas:
           {
             "donde_se_compro": "nombre de la tienda o proveedor (o vacío si no se ve)",
             "precio_compra": numero_total_en_dolares_o_null,
             "notas_compra": "resumen corto con número de factura y artículos comprados"
           }`
        : `Analiza esta foto de un producto, herramienta o material de almacén. Devuelve ÚNICAMENTE un JSON válido (sin texto adicional ni bloques markdown) con estas claves exactas:
           {
             "nombre": "nombre claro y corto del producto",
             "codigo": "código SKU o modelo si es visible, si no vacío",
             "categoria": "una categoría general como Herramientas, Eléctrico, Plomería, Ferretería, Pintura, Seguridad, Oficina o General",
             "marca": "marca del producto si es visible, si no vacío",
             "descripcion": "descripción técnica breve en 1 oración"
           }`;

      parts = [
        { text: promptFoto },
        { inline_data: { mime_type: mimeType || 'image/jpeg', data: imagenBase64 } }
      ];
    }

    const respuesta = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const data = await respuesta.json();
    if (!respuesta.ok) {
      return res.status(500).json({ error: data.error?.message || 'Error en Gemini' });
    }

    const texto = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const resultado = JSON.parse(texto);
    return res.status(200).json(resultado);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
