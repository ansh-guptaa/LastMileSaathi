import { useState } from "react";
import { type ScenarioViewModel } from "../../app/scenario";
import { Check, Building2, Truck, Navigation, FileBadge, Copy } from "lucide-react";
import { demoRoles } from "../../app/product";
import { useAuth } from "../../adapters/firebase/AuthProvider";

export function ProfileScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const auth = useAuth();
  const role = scenario.role;
  const initialData = scenario.profiles[role] || {};
  const [formData, setFormData] = useState<Record<string, string>>(initialData);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    scenario.updateProfile(role, formData);
  };

  // Shipper specific fields
  if (role === "shipper") {
    return (
      <main className="dashboard-content">
        <section className="panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">My Profile</span>
              <h2>{demoRoles[role].label} Settings</h2>
            </div>
            <Building2 size={18} />
          </div>
          <div className="profile-form">
            <label className="form-group">
              Company Name
              <input type="text" className="form-input" value={formData["companyName"] || ""} onChange={(e) => handleChange("companyName", e.target.value)} />
            </label>
            <label className="form-group">
              GSTIN Number
              <input type="text" className="form-input" value={formData["gstin"] || ""} onChange={(e) => handleChange("gstin", e.target.value)} />
            </label>
            <label className="form-group">
              Contact Person
              <input type="text" className="form-input" value={formData["contactPerson"] || ""} onChange={(e) => handleChange("contactPerson", e.target.value)} />
            </label>
            <label className="form-group">
              Phone Number
              <input type="tel" className="form-input" value={formData["phone"] || ""} onChange={(e) => handleChange("phone", e.target.value)} />
            </label>
            <label className="form-group">
              Default Pickup Address
              <textarea className="form-input" value={formData["address"] || ""} onChange={(e) => handleChange("address", e.target.value)} rows={3} />
            </label>
            <button className="action-button action-button--primary btn-fit" onClick={handleSave}>
              <Check size={16} /> Save Profile
            </button>
          </div>
        </section>
      </main>
    );
  }

  // Fleet Operator specific fields
  if (role === "fleet") {
    return (
      <main className="dashboard-content">
        <section className="panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">My Profile</span>
              <h2>{demoRoles[role].label} Settings</h2>
            </div>
            <Truck size={18} />
          </div>
          <div className="profile-form">
            <label className="form-group">
              Transport Company Name
              <input type="text" className="form-input" value={formData["companyName"] || ""} onChange={(e) => handleChange("companyName", e.target.value)} />
            </label>
            <label className="form-group">
              Transporter ID / PAN
              <input type="text" className="form-input" value={formData["transporterId"] || ""} onChange={(e) => handleChange("transporterId", e.target.value)} />
            </label>
            <label className="form-group">
              Fleet Size (No. of Vehicles)
              <input type="number" className="form-input" value={formData["fleetSize"] || ""} onChange={(e) => handleChange("fleetSize", e.target.value)} />
            </label>
            <label className="form-group">
              Primary Operating Routes
              <input type="text" className="form-input" value={formData["routes"] || ""} onChange={(e) => handleChange("routes", e.target.value)} placeholder="e.g. Mumbai - Pune" />
            </label>
            <label className="form-group">
              Office Address
              <textarea className="form-input" value={formData["address"] || ""} onChange={(e) => handleChange("address", e.target.value)} rows={3} />
            </label>
            <label className="form-group">
              Bank Account Details
              <textarea className="form-input" value={formData["bank"] || ""} onChange={(e) => handleChange("bank", e.target.value)} rows={2} />
            </label>
            <button className="action-button action-button--primary btn-fit" onClick={handleSave}>
              <Check size={16} /> Save Profile
            </button>
          </div>
        </section>
      </main>
    );
  }

  // Driver specific fields
  if (role === "driver") {
    return (
      <main className="dashboard-content">
        <section className="panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">My Profile</span>
              <h2>{demoRoles[role].label} Settings</h2>
            </div>
            <Navigation size={18} />
          </div>
          <div className="profile-form">
            <div className="driver-account-id"><span>Driver account ID</span><b>{auth.user?.uid ?? "Not signed in"}</b>{auth.user?.uid && <button type="button" onClick={() => void navigator.clipboard?.writeText(auth.user!.uid)}> <Copy size={14} /> Copy ID</button>}<small>Share this ID with your fleet operator to receive assigned trips automatically.</small></div>
            <label className="form-group">
              Full Legal Name
              <input type="text" className="form-input" value={formData["fullName"] || ""} onChange={(e) => handleChange("fullName", e.target.value)} />
            </label>
            <label className="form-group">
              Driving License Number
              <input type="text" className="form-input" value={formData["dlNumber"] || ""} onChange={(e) => handleChange("dlNumber", e.target.value)} />
            </label>
            <label className="form-group">
              License Expiry Date
              <input type="date" className="form-input" value={formData["dlExpiry"] || ""} onChange={(e) => handleChange("dlExpiry", e.target.value)} />
            </label>
            <label className="form-group">
              Assigned Vehicle Registration
              <input type="text" className="form-input" value={formData["vehicle"] || ""} onChange={(e) => handleChange("vehicle", e.target.value)} />
            </label>
            <label className="form-group">
              Emergency Contact (Name & Phone)
              <input type="text" className="form-input" value={formData["emergency"] || ""} onChange={(e) => handleChange("emergency", e.target.value)} />
            </label>
            <button className="action-button action-button--primary btn-fit" onClick={handleSave}>
              <Check size={16} /> Save Profile
            </button>
          </div>
        </section>
      </main>
    );
  }

  // Operations Admin specific fields
  return (
    <main className="dashboard-content">
      <section className="panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">My Profile</span>
            <h2>{demoRoles[role].label} Settings</h2>
          </div>
          <FileBadge size={18} />
        </div>
        <div className="profile-form">
          <label className="form-group">
            Full Name
            <input type="text" className="form-input" value={formData["fullName"] || ""} onChange={(e) => handleChange("fullName", e.target.value)} />
          </label>
          <label className="form-group">
            Admin Employee ID
            <input type="text" className="form-input" value={formData["empId"] || ""} onChange={(e) => handleChange("empId", e.target.value)} />
          </label>
          <label className="form-group">
            Department / Region
            <input type="text" className="form-input" value={formData["department"] || ""} onChange={(e) => handleChange("department", e.target.value)} />
          </label>
          <label className="form-group">
            Assigned Work Shift
            <select className="form-input" value={formData["shift"] || ""} onChange={(e) => handleChange("shift", e.target.value)}>
              <option value="">Select Shift</option>
              <option value="morning">Morning (6 AM - 2 PM)</option>
              <option value="evening">Evening (2 PM - 10 PM)</option>
              <option value="night">Night (10 PM - 6 AM)</option>
            </select>
          </label>
          <button className="action-button action-button--primary btn-fit" onClick={handleSave}>
            <Check size={16} /> Save Profile
          </button>
        </div>
      </section>
    </main>
  );
}
