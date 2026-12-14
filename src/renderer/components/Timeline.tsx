// === src/renderer/components/Timeline.tsx ===
import React, { useEffect, useState } from 'react';
import * as fileService from '../services/fileService';

interface TimelineEvent {
  id: string;
  date: string; // in-world date or real date
  title: string;
  description?: string;
}

export default function Timeline({ bookName }: { bookName: string }) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [newDate, setNewDate] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const filePath = `books/${bookName}/timeline.json`;

  // Load timeline from file
  useEffect(() => {
    (async () => {
      try {
        const res = await window.api.readFile(filePath);
        if (res?.success && res.data) {
          const parsed = JSON.parse(res.data);
          if (Array.isArray(parsed)) {
            setEvents(parsed);
          }
        }
      } catch (err) {
        // fallback to localStorage
        try {
          const saved = localStorage.getItem(`timeline-${bookName}`);
          if (saved) {
            setEvents(JSON.parse(saved));
          }
        } catch (_) {}
      }
    })();
  }, [bookName, filePath]);

  // Save timeline to file
  async function saveTimeline(newEvents: TimelineEvent[]) {
    try {
      const json = JSON.stringify(newEvents, null, 2);
      await fileService.writeText(filePath, json);
      setEvents(newEvents);
    } catch (err) {
      console.warn('[Timeline] failed to save, using localStorage', err);
      try {
        localStorage.setItem(`timeline-${bookName}`, JSON.stringify(newEvents));
        setEvents(newEvents);
      } catch (_) {}
    }
  }

  // Add new event
  function addEvent() {
    if (!newTitle.trim()) return;
    const event: TimelineEvent = {
      id: Date.now().toString(),
      date: newDate || new Date().toLocaleDateString(),
      title: newTitle,
      description: newDesc || undefined,
    };
    const updated = [...events, event];
    saveTimeline(updated);
    setNewDate('');
    setNewTitle('');
    setNewDesc('');
  }

  // Delete event
  function deleteEvent(id: string) {
    const updated = events.filter((e) => e.id !== id);
    saveTimeline(updated);
  }

  // Edit event inline (simple toggle)
  function toggleEdit(id: string) {
    setEditingId(editingId === id ? null : id);
  }

  // Update event
  function updateEvent(id: string, field: keyof TimelineEvent, value: string) {
    const updated = events.map((e) => (e.id === id ? { ...e, [field]: value } : e));
    saveTimeline(updated);
  }

  return (
    <div>
      {/* Add Event Form */}
      <div style={{ marginBottom: 12, padding: 12, background: 'var(--bg-color)', border: '1px solid var(--panel-border)', borderRadius: 4 }}>
        <input
          type="text"
          placeholder="Date (e.g., Year 1024, Day 3)"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          style={{
            width: '100%',
            padding: '6px 8px',
            marginBottom: 8,
            fontSize: 13,
            background: 'var(--panel-bg)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
          }}
        />
        <input
          type="text"
          placeholder="Event title"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          style={{
            width: '100%',
            padding: '6px 8px',
            marginBottom: 8,
            fontSize: 13,
            background: 'var(--panel-bg)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
          }}
        />
        <textarea
          placeholder="Description (optional)"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          rows={2}
          style={{
            width: '100%',
            padding: '6px 8px',
            marginBottom: 8,
            fontSize: 13,
            background: 'var(--panel-bg)',
            color: 'var(--text-color)',
            border: '1px solid var(--panel-border)',
            borderRadius: 4,
            resize: 'vertical',
          }}
        />
        <button
          onClick={addEvent}
          style={{
            width: '100%',
            padding: '6px 12px',
            fontSize: 12,
            background: 'var(--accent-color)',
            color: 'var(--button-text)',
            border: 'none',
            borderRadius: 4,
            cursor: 'pointer',
          }}
        >
          Add Event
        </button>
      </div>

      {/* Event List – let the outer sidebar scroll, avoid inner scrollbars */}
      <div>
        {events.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
            No events yet. Add your first timeline entry above.
          </div>
        )}
        {events.map((event) => (
          <div
            key={event.id}
            style={{
              marginBottom: 8,
              padding: 10,
              background: 'var(--bg-color)',
              border: '1px solid var(--panel-border)',
              borderRadius: 4,
            }}
          >
            {editingId === event.id ? (
              <>
                <input
                  type="text"
                  value={event.date}
                  onChange={(e) => updateEvent(event.id, 'date', e.target.value)}
                  style={{
                    width: '100%',
                    marginBottom: 6,
                    padding: '4px 6px',
                    fontSize: 12,
                    background: 'var(--panel-bg)',
                    color: 'var(--text-color)',
                    border: '1px solid var(--panel-border)',
                    borderRadius: 3,
                  }}
                />
                <input
                  type="text"
                  value={event.title}
                  onChange={(e) => updateEvent(event.id, 'title', e.target.value)}
                  style={{
                    width: '100%',
                    marginBottom: 6,
                    padding: '4px 6px',
                    fontSize: 12,
                    background: 'var(--panel-bg)',
                    color: 'var(--text-color)',
                    border: '1px solid var(--panel-border)',
                    borderRadius: 3,
                  }}
                />
                <textarea
                  value={event.description || ''}
                  onChange={(e) => updateEvent(event.id, 'description', e.target.value)}
                  rows={2}
                  style={{
                    width: '100%',
                    marginBottom: 6,
                    padding: '4px 6px',
                    fontSize: 12,
                    background: 'var(--panel-bg)',
                    color: 'var(--text-color)',
                    border: '1px solid var(--panel-border)',
                    borderRadius: 3,
                    resize: 'vertical',
                  }}
                />
              </>
            ) : (
              <>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{event.date}</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-color)', marginBottom: 4 }}>{event.title}</div>
                {event.description && (
                  <div style={{ fontSize: 12, color: 'var(--text-color)', whiteSpace: 'pre-wrap' }}>{event.description}</div>
                )}
              </>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                onClick={() => toggleEdit(event.id)}
                style={{
                  flex: 1,
                  padding: '4px 8px',
                  fontSize: 11,
                  background: 'var(--button-bg)',
                  color: 'var(--button-text)',
                  border: '1px solid var(--panel-border)',
                  borderRadius: 3,
                  cursor: 'pointer',
                }}
              >
                {editingId === event.id ? 'Done' : 'Edit'}
              </button>
              <button
                onClick={() => deleteEvent(event.id)}
                style={{
                  flex: 1,
                  padding: '4px 8px',
                  fontSize: 11,
                  background: 'var(--error-color, #c44)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 3,
                  cursor: 'pointer',
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
