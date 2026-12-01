export class OrderTemplateParser {
  static parse(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length === 0) return null;
    if (lines[0].toUpperCase() !== "PEDIDO") return null;

    const errors = [];
    const data = { items: [], entrega: null, direccion: null, nombre: null, telefono: null, observaciones: null };
    const itemLines = [];
    const seenGeneral = new Set();
    const known = new Set(["producto","variante","cantidad","entrega","modalidad","direccion","nombre","telefono","observaciones","items"]);

    function nk(k){ return String(k||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""); }

    for (let i=1;i<lines.length;i++){
      const line=lines[i];
      if (line.startsWith("-")){ itemLines.push(line.slice(1).trim()); continue; }
      const m=line.match(/^([^:]+):\s*(.*)$/);
      if(!m){ errors.push(`Línea malformada: "${line}"`); continue; }
      const field=nk(m[1]); const key=field==="modalidad" ? "entrega" : field; const value=m[2].trim();
      if (key==="items") continue;
      if (!known.has(key)){ errors.push(`Línea no reconocida: "${line}"`); continue; }

      if (["entrega","direccion","nombre","telefono","observaciones"].includes(key)) {
        if (seenGeneral.has(key)) {
          errors.push(`Campo duplicado: "${key}"`);
          continue;
        }
        seenGeneral.add(key);
      }

      switch(key){
        case "producto": data.items.push({productoTexto:value,varianteTexto:null,cantidadTexto:null}); break;
        case "variante": if(data.items.length) data.items[data.items.length-1].varianteTexto=value||null; break;
        case "cantidad": if(data.items.length) data.items[data.items.length-1].cantidadTexto=value; break;
        case "entrega": data.entrega=value; break;
        case "direccion": data.direccion=value; break;
        case "nombre": data.nombre=value; break;
        case "telefono": data.telefono=value; break;
        case "observaciones": data.observaciones=value; break;
      }
    }

    if (itemLines.length>0){
      const parsed=[];
      for(const il of itemLines){
        const parts=il.split("|").map(p=>p.trim());
        const item={productoTexto:null,varianteTexto:null,cantidadTexto:null};
        const itemSeen = new Set();
        for(const p of parts){
          const mm=p.match(/^([^:]+):\s*(.*)$/);
          if(!mm){ errors.push(`Línea malformada en ítem: "${p}"`); continue; }
          const k=nk(mm[1]); const v=mm[2].trim();
          if (!["producto","variante","cantidad"].includes(k)) { errors.push(`Campo no válido en ítem: "${k}"`); continue; }
          if (itemSeen.has(k)) { errors.push(`Campo duplicado en ítem: "${k}"`); continue; }
          itemSeen.add(k);
          if(k==="producto") item.productoTexto=v;
          else if(k==="variante") item.varianteTexto=v||null;
          else if(k==="cantidad") item.cantidadTexto=v;
        }
        parsed.push(item);
      }
      if(parsed.length) data.items=parsed;
    }

    if (!data.nombre || !data.nombre.trim()) {
      errors.push('Falta el campo obligatorio "Nombre".');
    }
    if (data.items.length === 0) {
      errors.push("Falta al menos un ítem con Producto y Cantidad válidos.");
    } else {
      data.items.forEach((item, index) => {
        const numeroItem = index + 1;
        if (!item.productoTexto?.trim()) {
          errors.push(`Ítem ${numeroItem}: falta el nombre del producto.`);
        }
        const cantidad = Number(item.cantidadTexto);
        if (!Number.isInteger(cantidad) || cantidad <= 0) {
          errors.push(
            `Ítem ${numeroItem}: cantidad inválida (debe ser entero mayor a 0).`,
          );
        }
      });
    }
    if (
      nk(data.entrega) === "envio" &&
      (!data.direccion || !data.direccion.trim())
    ) {
      errors.push("Falta el campo Dirección para entrega por envío.");
    }

    const ok=errors.length===0;
    if(!ok) return {ok:false,errors,data};
    return {ok:true,data,errors:[]};
  }
}