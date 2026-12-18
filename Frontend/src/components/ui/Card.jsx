function Card({ children, className = '' }) {
  return (
    <div className={`bg-surface-white rounded-xl p-5 border border-border ${className}`}>
      {children}
    </div>
  );
}

export default Card;
