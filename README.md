# 🚑 MyAmbulance – Smart Ambulance Booking & Emergency Response System

**MyAmbulance** is a web-based ambulance booking and emergency response management platform designed to simplify the process of requesting ambulances during medical emergencies. It connects users with available ambulances, drivers, and hospitals through a centralized platform.

The system provides real-time ambulance location tracking, driver request management, booking coordination, and hospital management to make emergency transportation more accessible, organized, and efficient.

---

## 🌟 Project Overview

During medical emergencies, finding an available ambulance and coordinating transportation to a suitable hospital can be challenging.

MyAmbulance addresses this problem by providing a centralized digital platform where users can request ambulances, track their assigned vehicles, and manage their bookings.

The platform includes dedicated dashboards for Users, Drivers, Hospitals, and Administrators, allowing each role to perform its respective operations.

---

## ✨ Key Features

### 👤 User Module
- User registration and secure login.
- Search and request available ambulances.
- Select ambulance services based on availability and requirements.
- View ambulance details and facilities.
- Enter pickup and hospital destination details.
- Track ambulance location on an interactive map.
- View booking history and booking status.
- Cancel bookings when permitted.
- Submit ratings and feedback.

### 🚑 Driver Module
- Driver registration and profile management.
- Driver verification and availability management.
- Receive incoming ambulance booking requests.
- Accept or reject booking requests.
- Manage ongoing ambulance trips.
- Share live ambulance location.
- Update trip and booking status.
- View assigned booking information.

### 🏥 Hospital Module
- Hospital registration and profile management.
- Manage hospital information and facilities.
- Manage ambulance-related booking information.
- View incoming hospital-related booking details.
- Maintain hospital availability information.

### 🛡️ Administrator Module
- Centralized administration dashboard.
- Manage registered users.
- Manage and verify drivers.
- Manage ambulance records.
- Manage hospital information.
- Monitor ambulance bookings.
- View system statistics and reports.
- Manage platform operations.

---

## 🗺️ Live Ambulance Tracking

MyAmbulance incorporates interactive map functionality to visualize ambulance locations and support live trip tracking.

Key capabilities include:

- Interactive maps using Leaflet.
- Real-time location communication using Socket.IO.
- Ambulance location updates.
- Pickup and hospital destination visualization.
- Live ambulance movement during the booking process.
- Trip status updates throughout the journey.

---

## 🔄 Ambulance Booking Workflow

1. User registers or logs into the application.
2. User enters pickup location and hospital destination.
3. System displays available ambulance options.
4. User selects an ambulance and submits a booking request.
5. The booking request is made available to the driver.
6. Driver accepts or rejects the request.
7. Once accepted, the user can track the ambulance.
8. Driver manages the trip and updates its status.
9. The trip is completed after reaching the destination.
10. User can submit feedback and ratings.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React.js |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| Icons | Lucide React |
| Backend | Node.js |
| Database | MongoDB |
| Real-Time Communication | Socket.IO |
| Map Integration | Leaflet |
| API Communication | REST API |
| Version Control | Git & GitHub |
| Development Environment | Visual Studio Code |

---

## 🏗️ Project Structure

```text
MyAmbulance/
│
├── .github/
│   └── workflows/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── middleware/
│   └── ...
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── assets/
│   │   └── ...
│   └── ...
│
├── screenshots/
│
├── docs/
│
├── .gitignore
├── README.md
├── package.json
└── package-lock.json
```

*Note: The directory structure above is an overview. Individual folders may differ depending on the current implementation.*

---

## ⚙️ Installation & Setup

Follow these steps to run the project locally.

### Prerequisites

Install the following before starting:

- Node.js
- npm
- MongoDB
- Git
- Visual Studio Code (recommended)

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

```bash
cd MyAmbulance
```

### 2. Backend Setup

Open a terminal:

```bash
cd backend
npm install
```

Configure the required environment variables using your project's existing environment configuration.

Start the backend using the development script defined in `backend/package.json`.

```bash
npm run dev
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
```

Start the frontend:

```bash
npm run dev
```

### 4. Database Configuration

Make sure MongoDB is running and configure the database connection through the appropriate backend environment variables.

The application requires a properly configured database to manage users, drivers, ambulances, hospitals, bookings, and other system records.

---

## 🔐 Security Features

- Role-based access control.
- Protected application routes.
- Password hashing.
- JWT-based authentication.
- User and driver authorization.
- Driver verification.
- Booking ownership validation.
- Protected API operations.

---

## 📸 Application Screenshots

The `screenshots/` directory contains screenshots demonstrating the different modules and functionalities of MyAmbulance.

Screenshots include:

- User dashboard.
- Ambulance search and booking.
- Ambulance details.
- Live ambulance tracking.
- Driver dashboard.
- Driver booking requests.
- Hospital dashboard.
- Administrator dashboard.
- User and driver management.
- Booking management.

---

## 🗄️ Database Design

MyAmbulance uses MongoDB to store and manage application information.

The database includes collections covering:

- Users
- Drivers
- Ambulances
- Paramedics
- Hospitals
- Bookings
- Location Updates
- Notifications
- Feedback
- Audit Logs
- Data Retention Policies

Relationships between these collections support booking management, ambulance operations, location tracking, and system administration.

---

## 🎯 Project Objectives

- Simplify ambulance booking during medical emergencies.
- Reduce the difficulty of finding available ambulance services.
- Enable users to monitor ambulance movement.
- Improve communication between users and drivers.
- Provide centralized hospital and ambulance management.
- Maintain organized booking and trip records.
- Improve emergency transportation coordination through technology.

---

## 🔮 Future Scope

Potential improvements include:

- Integration with additional hospital networks.
- Advanced ambulance availability and dispatch optimization.
- SMS and WhatsApp emergency notifications.
- Integration with payment gateways.
- Advanced hospital recommendation functionality.
- Improved emergency response analytics.
- Dedicated Android and iOS applications.

---

## 👨‍💻 Author

**Omkar Kamble**

MCA Student | Full Stack Developer | Cloud & DevOps Enthusiast

GitHub: [Your GitHub Profile](YOUR_GITHUB_PROFILE_URL)

---

## 📄 License

This project was developed as an academic MCA project.

All rights reserved by the project author unless otherwise specified.

---

<p align="center">
  <b>MyAmbulance – Making Emergency Transportation More Accessible.</b>
  <br/>
  🚑 Every Second Matters.
</p>
