# Map Editor - Исправления Сессия 3

## Проблемы которые были исправлены

### 1. ✅ Правое окно (RightPanel) не видно
**Проблема**: Правая панель была за пределами видимой области  
**Причина**: MapPage не гарантировал что все три панели видны одновременно  
**Решение**:
- Обернул LeftPanel и RightPanel в div с `flexShrink: 0` для гарантии что они не сжимаются
- Добавил `width: '100%'` на контейнер для полной ширины
- Теперь layout: LeftPanel (280px) | MapCanvas (flex) | RightPanel (320px)

**Файлы**: `MapPage.tsx`

### 2. ✅ Ластик удалял ВСЮ линию
**Проблема**: При прикосновении ластика к линии - удалялась вся линия полностью  
**Решение**:
- Переписана логика ластика в `handleMouseMove`
- Вместо удаления всей линии - теперь удаляются только ТОЧКИ в радиусе ластика
- Добавлен `eraserRadius = 15` для контроля размера ластика
- Алгоритм: для каждой точки в линии проверяется расстояние до курсора
- Если расстояние > eraserRadius - точка остается, иначе удаляется
- Если после удаления остается < 4 точек - линия полностью удаляется

**Техника**:
```typescript
const eraserRadius = 15;
const newPoints: number[] = [];
for (let i = 0; i < path.points.length; i += 2) {
  const px = path.points[i];
  const py = path.points[i + 1];
  const dist = Math.sqrt((px - pos.x)**2 + (py - pos.y)**2);
  if (dist > eraserRadius) {
    newPoints.push(px, py);
  }
}
if (newPoints.length >= 4) {
  return { ...path, points: newPoints };
}
```

**Файлы**: `MapCanvas.tsx` - `handleMouseMove()`

### 3. ✅ Background меню было пусто / не раскрывалось
**Проблема**: Раздел BACKGROUND в LeftPanel был пуст и не раскрывался  
**Причина**: Использование HTML `<details>` элемента с React состоянием не работает корректно  
**Решение**:
- Заменены все `<details>/<summary>` на обычные `<div>` элементы
- Управление открытием/закрытием теперь полностью через React состояние (layersExpanded, bgExpanded, controlsExpanded)
- Применено ко всем трем разделам: LAYERS, BACKGROUND, MAP CONTROLS
- Добавлены border-top для визуального разделения секций

**Изменения**:
- LAYERS: `<details>` → `<div>` с onClick на заголовок
- BACKGROUND: `<details>` → `<div>` с onClick на заголовок + кнопка Upload Image
- MAP CONTROLS: `<details>` → `<div>` с onClick на заголовок

**Файлы**: `LeftPanel.tsx` - все три раздела

## Технические детали

### Layout исправления (MapPage.tsx)
```tsx
<div style={{ display: 'flex', flexDirection: 'row', flex: 1, minHeight: 0, height: '100%', width: '100%' }}>
  <div style={{ flexShrink: 0 }}>
    <LeftPanel ... />
  </div>
  <div style={{ flex: 1, minHeight: 0, ... }}>
    <MapCanvas ... />
  </div>
  <div style={{ flexShrink: 0 }}>
    <RightPanel ... />
  </div>
</div>
```

Key: `flexShrink: 0` предотвращает сжатие панелей, `flex: 1` позволяет канвасу занять оставшееся место

### Ластик (MapCanvas.tsx)
- Радиус: 15 пиксел (легко настраивается через eraserRadius константу)
- Удаляет только точки в радиусе, не всю линию
- Удаляет линию полностью если осталось < 4 точек (нечего рисовать)
- Также удаляет маркеры в радиусе ластика

### Details → Div замена
Паттерн для каждой секции:
```tsx
<div style={{ display: 'flex', flexDirection: 'column', padding: '8px 0', borderTop: '1px solid #d2c198' }}>
  <div onClick={() => setState(!state)} style={{...}}>
    <p>Section Name</p>
    <span style={{ transform: state ? 'rotate(180deg)' : 'rotate(0deg)' }}>⋁</span>
  </div>
  {state && (
    <div style={{ padding: '8px 12px' }}>
      {/* содержимое */}
    </div>
  )}
</div>
```

## Статус компиляции

✅ **Нет TypeScript ошибок**  
✅ **HMR готов к использованию**  
✅ **Все файлы скомпилированы**

## Что тестировать

1. **Видимость RightPanel**:
   - Откройся приложение
   - Справа должна быть видна синяя панель с вкладками PROPERTIES, KNOWLEDGE BASE, SETTINGS
   - Панель должна быть видна одновременно с левой и центральной панелями

2. **Ластик**:
   - Нажми кнопку Erase (третья кнопка)
   - Нарисуй несколько линий
   - Проведи ластиком через линию
   - Ластик должен стирать ЧАСТЬ линии, а не всю

3. **Background раздел**:
   - В LEFT PANEL найди раздел BACKGROUND
   - Нажми на него - должно разворачиваться/сворачиваться
   - Должна быть видна кнопка "📤 Upload Image"
   - При нажатии на кнопку - открывается file picker

## Файлы которые были обновлены

1. **MapPage.tsx**
   - Обновлен layout с flexShrink для панелей
   - Гарантирует что все три панели видны

2. **LeftPanel.tsx**
   - Заменены `<details>` на `<div>` для LAYERS, BACKGROUND, MAP CONTROLS
   - Полное управление состоянием через React

3. **MapCanvas.tsx**
   - Переписана логика ластика в handleMouseMove
   - Добавлен eraserRadius для контроля размера
   - Удаляются только точки в радиусе, не вся линия

## Следующие улучшения (опционально)

- [ ] Регулируемый размер ластика (слайдер в toolbar)
- [ ] Сглаживание удаленных линий (не рубленые края)
- [ ] Поддержка undo/redo для операций с ластиком
- [ ] Сохранение информации о разворотах (какие разделы раскрыты)
- [ ] Анимация раскрытия/сворачивания разделов
