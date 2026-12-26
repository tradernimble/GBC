import Header from './Header';
import Sidebar from './Sidebar';

export default function Layout({ title, subtitle, showDescription, showSidebar = true, children }) {
  return (
    <div className="app-shell">
      <Header title={title} subtitle={subtitle} showDescription={showDescription} />
      <div className="app-body">
        {showSidebar && <Sidebar />}
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
