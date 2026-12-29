export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Falta configurar GEMINI_API_KEY en Vercel' });
  }

  try {
    const { imagenBase64, mimeType, texto: textoEntrada, tipo } = req.body;

    let parts = [];

    if (tipo === 'texto_solicitud') {
      if (!textoEntrada || !textoEntrada.trim()) {
        return res.status(400).json({ error: 'No se recibió ningún texto para analizar' });
      }

      const promptTexto = `Analiza el siguiente mensaje de WhatsApp con una solicitud de compra de materiales para una obra o almacén.
Devuelve ÚNICAMENTE un JSON válido (sin texto adicional ni bloques markdown) con estas claves exactas:
{
  "codigo_obra": "código de obra en mayúsculas si aparece en el texto (ej: OB-2026-014, COD-123), o cadena vacía si no aparece",
  "obra": "nombre de la obra, planta o proyecto (o vacío si no se menciona)",
  "solicitante": "nombre de la persona que solicita (o vacío si no se menciona)",
  "tiempo": "elige exactamente una de estas opciones según la urgencia: Inmediato (Hoy), 24 a 48 horas, Esta semana, o Programado",
  "notas": "cualquier detalle adicional relevante (supervisor, planta, marca preferida, observaciones) o vacío",
  "items": [
    {
      "nombre": "nombre claro del material o producto",
      "cantidad": 1,
      "unidad": "Unidad, Metros, Cajas, Galones, Rollos, Bolsas, etc."
    }
  ]
}

Mensaje a analizar:
"""
${textoEntrada}
"""`;

      parts = [{ text: promptTexto }];
    } else {
      if (!imagenBase64) {
        return res.status(400).json({ error: 'No se recibió ninguna imagen' });
      }

      const promptImagen = tipo === 'factura'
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
        { text: promptImagen },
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
