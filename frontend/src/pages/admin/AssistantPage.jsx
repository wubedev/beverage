import { useState, useRef, useEffect } from 'react';
import { assistantChat } from '../../services/api.service';

export default function AssistantPage() {
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'Hello! I can help you with KPIs, stock levels, debts, sales data, and more. What would you like to know?' }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    const res = await assistantChat(userMsg);
    setLoading(false);
    if (res.success) {
      setMessages(prev => [...prev, { role: 'assistant', text: res.data.response }]);
    } else {
      setMessages(prev => [...prev, { role: 'assistant', text: `Error: ${res.message}` }]);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-bold mb-4">AI Assistant</h1>
      <div className="flex-1 bg-white rounded-lg shadow overflow-y-auto p-4 mb-4">
        {messages.map((m, i) => (
          <div key={i} className={`mb-3 ${m.role === 'user' ? 'text-right' : ''}`}>
            <div className={`inline-block max-w-2xl px-4 py-2 rounded-lg text-sm whitespace-pre-wrap ${
              m.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800'
            }`}>{m.text}</div>
          </div>
        ))}
        {loading && <div className="text-gray-400 text-sm">Thinking...</div>}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input value={input} onChange={e => setInput(e.target.value)} placeholder="Ask about KPIs, stock, debts, profits..."
          className="flex-1 border rounded-lg px-4 py-2" disabled={loading} />
        <button type="submit" className="bg-blue-600 text-white px-6 py-2 rounded-lg" disabled={loading}>Send</button>
      </form>
    </div>
  );
}
