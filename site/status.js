// Estado inferido da recepção no banco, não da sessão MQTT do dispositivo.
export function streamStatus({latest,now,live,simulation=false,apiState='idle',staleMs=20000}) {
  if (simulation) return {text:latest?'Simulação':'Sem amostras demo',tone:'warn'};
  if (apiState==='error') return {text:'Estado não confirmado',tone:'warn'};
  if (apiState!=='ok') return {text:'Aguardando consulta',tone:''};
  if (!latest) return {text:'Sem registros',tone:'warn'};
  if (!live) return {text:'Histórico',tone:''};
  const age=now-latest;
  if (age < -5000) return {text:'Relógio divergente',tone:'warn'};
  return age<=staleMs?{text:'Pacotes recentes',tone:'good'}:{text:'Sem dados recentes',tone:'warn'};
}
