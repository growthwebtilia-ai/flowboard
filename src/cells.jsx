import { Avatar, Popover } from './ui.jsx';

export function LabelCell({ value, options, onChange }) {
  const cur = options[value] || Object.values(options)[0];
  return (
    <Popover
      width={190}
      className="fill"
      button={<div className="label-cell" style={{ background: cur.color }}>{cur.label}</div>}
    >
      {(close) => (
        <div className="opt-list">
          {Object.entries(options).map(([k, o]) => (
            <div key={k} className="opt" style={{ background: o.color }} onClick={() => { onChange(k); close(); }}>
              {o.label}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

export function PersonCell({ assigneeId, members, onChange }) {
  const cur = members.find((m) => m.id === assigneeId);
  return (
    <Popover width={250} className="fill" button={<div className="person-cell"><Avatar person={cur} /></div>}>
      {(close) => (
        <div className="menu-list">
          <div className="menu-item" onClick={() => { onChange(null); close(); }}>Sin asignar</div>
          {members.map((m) => (
            <div key={m.id} className="menu-item" onClick={() => { onChange(m.id); close(); }}>
              <Avatar person={m} size={22} />
              <span>{m.full_name || m.email}</span>
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}
