import './common-ui.css';

export default function ActionButton({ as: Component = 'button', variant = 'primary', className = '', children, ...props }) {
  return <Component className={`ui-button ui-button-${variant} ${className}`.trim()} {...props}>{children}</Component>;
}
